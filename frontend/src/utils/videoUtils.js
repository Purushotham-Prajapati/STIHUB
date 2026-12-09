export const getApiBase = () => {
    if (typeof window !== 'undefined') {
        const host = window.location.hostname;
        if (host === 'localhost' || host === '127.0.0.1') {
            return 'http://localhost:5000/api';
        }
    }
    return '/api';
};

export const extractGoogleDriveFileId = (itemOrUrl) => {
    if (!itemOrUrl) return '';
    let url = itemOrUrl;
    if (typeof itemOrUrl === 'object') {
        if (itemOrUrl.googleDriveFileId) return itemOrUrl.googleDriveFileId;
        url = itemOrUrl.videoUrl || '';
    }
    if (typeof url !== 'string') return '';
    const fileMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (fileMatch) return fileMatch[1];
    const queryMatch = url.match(/drive\.(?:google|usercontent\.google)\.com\/(?:open|uc|download)\?(?:[^#]*&)?id=([a-zA-Z0-9_-]+)/);
    return queryMatch ? queryMatch[1] : '';
};

export const getYouTubeEmbedUrl = (url) => {
    if (!url || typeof url !== 'string') return null;
    const ytMatch = url.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|shorts\/|watch\?v=|watch\?.+&v=))([\w-]{11})/);
    if (ytMatch) return `https://www.youtube.com/embed/${ytMatch[1]}?autoplay=1`;
    return null;
};

export const getVideoPlaybackConfig = (video, apiBase = getApiBase()) => {
    if (!video) {
        return { embedUrl: null, directSrc: '', fallbackEmbedUrl: '', externalUrl: '', driveFileId: '' };
    }

    const ytEmbed = getYouTubeEmbedUrl(video.videoUrl);
    if (ytEmbed) {
        return {
            embedUrl: ytEmbed,
            directSrc: '',
            fallbackEmbedUrl: '',
            externalUrl: video.videoUrl || '',
            driveFileId: '',
        };
    }

    const driveFileId = extractGoogleDriveFileId(video);
    if (driveFileId) {
        return {
            embedUrl: null,
            directSrc: `${apiBase}/gallery/stream-drive/${driveFileId}`,
            fallbackEmbedUrl: `https://drive.google.com/file/d/${driveFileId}/preview`,
            externalUrl: `https://drive.google.com/file/d/${driveFileId}/view`,
            driveFileId,
        };
    }

    return {
        embedUrl: null,
        directSrc: video.videoUrl || '',
        fallbackEmbedUrl: '',
        externalUrl: video.videoUrl || '',
        driveFileId: '',
    };
};
