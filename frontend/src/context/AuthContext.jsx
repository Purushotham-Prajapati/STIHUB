import React, { createContext, useContext, useState, useEffect } from 'react';
import axios from 'axios';

const getBaseUrl = () => {
    if (typeof window !== 'undefined') {
        const host = window.location.hostname;
        if (host === 'localhost' || host === '127.0.0.1') {
            return 'http://localhost:5000/api';
        }
    }
    return '/api';
};

// Create an Axios instance for API calls
export const api = axios.create({
    baseURL: getBaseUrl(),
    withCredentials: true, // Crucial for sending/receiving HttpOnly cookies
});

const AuthContext = createContext();

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }) => {
    const isAdminRoute = typeof window !== 'undefined' && window.location.pathname.startsWith('/sti-');
    const hasAdminHint = typeof window !== 'undefined' && sessionStorage.getItem('stihub_admin_session') === '1';

    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(isAdminRoute || hasAdminHint);
    const [checked, setChecked] = useState(false);

    const checkAuth = async () => {
        setLoading(true);
        try {
            const { data } = await api.get('/auth/check');
            setUser(data);
            try { sessionStorage.setItem('stihub_admin_session', '1'); } catch {}
        } catch {
            setUser(null);
            try { sessionStorage.removeItem('stihub_admin_session'); } catch {}
        } finally {
            setLoading(false);
            setChecked(true);
        }
    };

    // Only verify admin session on admin routes or when an admin session hint exists;
    // never block public Home/Gallery visitors behind a cold-start auth round-trip.
    useEffect(() => {
        if (isAdminRoute || hasAdminHint) {
            checkAuth();
        }
    }, [isAdminRoute, hasAdminHint]);

    const login = async (email, password) => {
        const { data } = await api.post('/auth/login', { email, password });
        setUser(data);
        setChecked(true);
        setLoading(false);
        try { sessionStorage.setItem('stihub_admin_session', '1'); } catch {}
        return data;
    };

    const logout = async () => {
        await api.post('/auth/logout');
        setUser(null);
        setChecked(true);
        try { sessionStorage.removeItem('stihub_admin_session'); } catch {}
    };

    return (
        <AuthContext.Provider value={{ user, login, logout, loading, checked, checkAuth }}>
            {children}
        </AuthContext.Provider>
    );
};
