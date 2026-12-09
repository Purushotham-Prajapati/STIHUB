import fs from 'fs';
import path from 'path';

const REDIRECT_URI = 'http://localhost:5000/api/gallery/google-oauth-callback';

const cleanEnv = (val) => (typeof val === 'string' ? val.replace(/^["']|["']$/g, '').trim() : '');

let driveDepsPromise = null;
const loadDriveDeps = () => {
    if (!driveDepsPromise) {
        driveDepsPromise = Promise.all([
            import('@googleapis/drive'),
            import('google-auth-library'),
        ]).then(([driveMod, authMod]) => ({
            drive: driveMod.drive,
            OAuth2Client: authMod.OAuth2Client,
            JWT: authMod.JWT,
        }));
    }
    return driveDepsPromise;
};

let cachedServiceAccount = { key: '', client: null };
let cachedOAuth2 = { key: '', client: null };
let oauthInvalidUntil = 0;

export const markOAuthRefreshTokenInvalid = () => {
    oauthInvalidUntil = Date.now() + 5 * 60 * 1000;
};

export const isOAuthRefreshTokenMarkedInvalid = () => Date.now() < oauthInvalidUntil;

/**
 * Returns a cached Service Account Google Drive client (never expires).
 */
export const getServiceAccountDriveClient = async () => {
    const clientEmail = cleanEnv(process.env.GOOGLE_DRIVE_CLIENT_EMAIL);
    const rawPrivateKey = cleanEnv(process.env.GOOGLE_DRIVE_PRIVATE_KEY);
    if (!clientEmail || !rawPrivateKey) return null;

    const privateKey = rawPrivateKey.replace(/\\\\n/g, '\n').replace(/\\n/g, '\n');
    const cacheKey = `${clientEmail}:${privateKey.length}`;

    if (cachedServiceAccount.key === cacheKey && cachedServiceAccount.client) {
        return cachedServiceAccount.client;
    }

    const { drive, JWT } = await loadDriveDeps();
    const auth = new JWT({
        email: clientEmail,
        key: privateKey,
        scopes: ['https://www.googleapis.com/auth/drive'],
    });
    const client = drive({ version: 'v3', auth });
    cachedServiceAccount = { key: cacheKey, client };
    return client;
};

/**
 * Returns a cached OAuth2 Google Drive client using the saved refresh token.
 */
export const getOAuth2DriveClient = async () => {
    const clientId = cleanEnv(process.env.GOOGLE_DRIVE_CLIENT_ID);
    const clientSecret = cleanEnv(process.env.GOOGLE_DRIVE_CLIENT_SECRET);
    const refreshToken = cleanEnv(process.env.GOOGLE_DRIVE_REFRESH_TOKEN);
    if (!clientId || !clientSecret || !refreshToken) return null;

    const cacheKey = `${clientId}:${refreshToken.slice(-12)}`;
    if (cachedOAuth2.key === cacheKey && cachedOAuth2.client) {
        return cachedOAuth2.client;
    }

    const { drive, OAuth2Client } = await loadDriveDeps();
    const oauth2Client = new OAuth2Client(clientId, clientSecret, REDIRECT_URI);
    oauth2Client.setCredentials({ refresh_token: refreshToken });
    const client = drive({ version: 'v3', auth: oauth2Client });
    cachedOAuth2 = { key: cacheKey, client };
    return client;
};

/**
 * Returns authenticated Drive clients ordered for reading/streaming files.
 * Prefers Service Account (does not suffer from 7-day OAuth Testing expiration),
 * falling back to OAuth2 for private files.
 */
export const getDriveReadClients = async () => {
    const clients = [];
    const sa = await getServiceAccountDriveClient();
    if (sa) clients.push({ type: 'service-account', client: sa });

    if (!isOAuthRefreshTokenMarkedInvalid()) {
        const oauth = await getOAuth2DriveClient();
        if (oauth) clients.push({ type: 'oauth2', client: oauth });
    }
    return clients;
};

/**
 * Returns an authenticated Google Drive client:
 * 1. Uses OAuth2 with Refresh Token if available (uses user's 15GB quota).
 * 2. Falls back to Service Account if OAuth2 is not configured.
 */
export const getDriveClient = async () => {
    if (!isOAuthRefreshTokenMarkedInvalid()) {
        const oauth = await getOAuth2DriveClient();
        if (oauth) return oauth;
    }

    const sa = await getServiceAccountDriveClient();
    if (sa) return sa;

    throw new Error('Google Drive credentials not configured. Please authorize Google Drive in .env.');
};

/**
 * Generates the OAuth2 Authorization URL
 */
export const getOAuth2AuthUrl = async () => {
    const clientId = cleanEnv(process.env.GOOGLE_DRIVE_CLIENT_ID);
    const clientSecret = cleanEnv(process.env.GOOGLE_DRIVE_CLIENT_SECRET);
    if (!clientId || !clientSecret) {
        throw new Error('GOOGLE_DRIVE_CLIENT_ID and GOOGLE_DRIVE_CLIENT_SECRET must be set in .env');
    }
    const { OAuth2Client } = await loadDriveDeps();
    const oauth2Client = new OAuth2Client(clientId, clientSecret, REDIRECT_URI);
    return oauth2Client.generateAuthUrl({
        access_type: 'offline',
        prompt: 'consent',
        scope: ['https://www.googleapis.com/auth/drive.file', 'https://www.googleapis.com/auth/drive'],
    });
};

/**
 * Exchanges auth code for refresh token and saves to .env
 */
export const exchangeCodeForTokens = async (code) => {
    const clientId = cleanEnv(process.env.GOOGLE_DRIVE_CLIENT_ID);
    const clientSecret = cleanEnv(process.env.GOOGLE_DRIVE_CLIENT_SECRET);
    const { OAuth2Client } = await loadDriveDeps();
    const oauth2Client = new OAuth2Client(clientId, clientSecret, REDIRECT_URI);
    const { tokens } = await oauth2Client.getToken(code);

    if (tokens.refresh_token) {
        const envPath = path.resolve('.env');
        let envContent = '';
        if (fs.existsSync(envPath)) {
            envContent = fs.readFileSync(envPath, 'utf-8');
        }

        if (envContent.includes('GOOGLE_DRIVE_REFRESH_TOKEN=')) {
            envContent = envContent.replace(
                /GOOGLE_DRIVE_REFRESH_TOKEN=.*/g,
                `GOOGLE_DRIVE_REFRESH_TOKEN="${tokens.refresh_token}"`
            );
        } else {
            envContent += `\nGOOGLE_DRIVE_REFRESH_TOKEN="${tokens.refresh_token}"\n`;
        }
        try {
            fs.writeFileSync(envPath, envContent, 'utf-8');
            console.log('Saved GOOGLE_DRIVE_REFRESH_TOKEN to .env successfully.');
        } catch (writeErr) {
            console.warn('Could not write token to .env (serverless environment):', writeErr.message);
        }
        process.env.GOOGLE_DRIVE_REFRESH_TOKEN = tokens.refresh_token;
        oauthInvalidUntil = 0;
        cachedOAuth2 = { key: '', client: null };
    }

    return tokens;
};

/**
 * Uploads a local file stream to Google Drive, sets public read permission,
 * and returns the embeddable preview URL and file ID.
 */
export const uploadFileToGoogleDrive = async (filePath, fileName, mimeType = 'video/mp4') => {
    const drive = await getDriveClient();
    const folderId = cleanEnv(process.env.GOOGLE_DRIVE_FOLDER_ID);

    const requestBody = {
        name: fileName,
    };

    if (folderId) {
        requestBody.parents = [folderId];
    }

    const media = {
        mimeType,
        body: fs.createReadStream(filePath),
    };

    // 1. Upload file into target folder
    const uploadRes = await drive.files.create({
        requestBody,
        media,
        fields: 'id, name, webViewLink, webContentLink',
        supportsAllDrives: true,
    });

    const fileId = uploadRes.data.id;

    // 2. Grant public read permission so website visitors can stream the video
    try {
        await drive.permissions.create({
            fileId,
            requestBody: {
                role: 'reader',
                type: 'anyone',
            },
            supportsAllDrives: true,
        });
    } catch (permErr) {
        console.warn('Could not set public permission on Google Drive file:', permErr.message);
    }

    return {
        fileId,
        videoUrl: `https://drive.google.com/file/d/${fileId}/preview`,
        webViewLink: uploadRes.data.webViewLink,
    };
};

/**
 * Deletes a file from Google Drive by its file ID.
 */
export const deleteFileFromGoogleDrive = async (fileId) => {
    if (!fileId) return;
    try {
        const drive = await getDriveClient();
        await drive.files.delete({ fileId, supportsAllDrives: true });
        console.log(`Deleted Google Drive file: ${fileId}`);
    } catch (err) {
        console.warn(`Failed to delete Google Drive file ${fileId}:`, err.message);
    }
};

export default getDriveClient;
