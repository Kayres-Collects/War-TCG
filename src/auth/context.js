import { createContext, useContext } from 'react';

export const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export const USERNAME_RE = /^[A-Za-z0-9_]{3,20}$/;
