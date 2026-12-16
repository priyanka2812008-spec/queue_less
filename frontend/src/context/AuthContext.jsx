import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '../api/axios';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const raw = localStorage.getItem('queueless_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [doctorProfile, setDoctorProfile] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem('queueless_token'));
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('queueless_token')));

  const refreshMe = useCallback(async () => {
    const storedToken = localStorage.getItem('queueless_token');
    if (!storedToken) {
      setLoading(false);
      return;
    }
    try {
      const { data } = await api.get('/auth/me');
      setUser(data.user);
      setDoctorProfile(data.doctorProfile || null);
      localStorage.setItem('queueless_user', JSON.stringify(data.user));
    } catch {
      localStorage.removeItem('queueless_token');
      localStorage.removeItem('queueless_user');
      setToken(null);
      setUser(null);
      setDoctorProfile(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const login = async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    localStorage.setItem('queueless_token', data.token);
    localStorage.setItem('queueless_user', JSON.stringify(data.user));
    setToken(data.token);
    setUser(data.user);
    setDoctorProfile(data.doctorProfile || null);
    return data;
  };

  const register = async (payload) => {
    const { data } = await api.post('/auth/register', payload);
    localStorage.setItem('queueless_token', data.token);
    localStorage.setItem('queueless_user', JSON.stringify(data.user));
    setToken(data.token);
    setUser(data.user);
    setDoctorProfile(null);
    return data;
  };

  const logout = () => {
    localStorage.removeItem('queueless_token');
    localStorage.removeItem('queueless_user');
    setToken(null);
    setUser(null);
    setDoctorProfile(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        doctorProfile,
        token,
        loading,
        login,
        register,
        logout,
        refreshMe,
        isAuthenticated: Boolean(user && token),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
