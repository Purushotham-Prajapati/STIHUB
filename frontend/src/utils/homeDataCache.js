import { api } from '../context/AuthContext';

let cachedHomeData = null;
let cachedAt = 0;
let inFlightPromise = null;
const HOME_CACHE_TTL_MS = 30 * 1000;

export const invalidateHomeDataCache = () => {
    cachedHomeData = null;
    cachedAt = 0;
    inFlightPromise = null;
};

/**
 * Fetches homepage data (sliders, engagement cards, livelihoods, news) in a single
 * shared API call instead of 4 separate serverless requests.
 */
export const getHomeBootstrapData = async () => {
    const now = Date.now();
    if (cachedHomeData && (now - cachedAt) < HOME_CACHE_TTL_MS) {
        return cachedHomeData;
    }

    if (!inFlightPromise) {
        inFlightPromise = api.get('/home-data')
            .then(({ data }) => {
                cachedHomeData = data;
                cachedAt = Date.now();
                return data;
            })
            .finally(() => {
                inFlightPromise = null;
            });
    }

    return inFlightPromise;
};
