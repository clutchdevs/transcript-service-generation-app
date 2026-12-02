import { Injectable, inject, signal, computed } from '@angular/core';
import { Observable, from, firstValueFrom } from 'rxjs';
import { Api, ApiResponse } from '../api/api';
import { STORAGE_KEYS } from '../../constants/storage';

// Interfaces for authentication
export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}

export interface AuthResponse {
  user: {
    id: string;
    email: string;
    name: string;
    createdAt: string;
    updatedAt: string;
  };
  accessToken: string;
  refreshToken: string;
}

export interface RegisterResponse {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  firstName?: string;
  lastName?: string;
}

// Backend DTOs
interface UserProfileDto {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

// Structured error thrown by Api service
interface ValidationIssue {
  path: Array<string | number>;
  validation?: string;
  code?: string;
  message: string;
}

interface ApiThrownError {
  isApiError?: boolean;
  message: string;
  userMessage?: string;
  status?: number;
  issues?: ValidationIssue[];
}

// API endpoints
const AUTH_ENDPOINTS = {
  LOGIN: '/api/auth/login',
  REGISTER: '/api/auth/register',
  LOGOUT: '/api/auth/logout',
  REFRESH_TOKEN: '/api/auth/refresh-token',
  RESET_PASSWORD: '/api/auth/reset-password',
  FORGOT_PASSWORD: '/api/auth/forgot-password'
} as const;

const USER_ENDPOINTS = {
  PROFILE: '/api/user/profile'
} as const;

export interface ForgotPasswordRequest {
  email: string;
}

export interface ResetPasswordRequest {
  token: string;
  password: string;
}

export interface MessageResponse {
  statusCode: number;
  message: string;
}

// Centralized auth state interface
export interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
}

// Initial state
const initialState: AuthState = {
  user: null,
  isAuthenticated: false,
  isLoading: false,
  error: null
};

@Injectable({
  providedIn: 'root'
})
export class Auth {
  private api = inject(Api);

  // Centralized state signal
  private authState = signal<AuthState>(initialState);
  private profileLoadPromise: Promise<void> | null = null;
  private authStatusPromise: Promise<boolean> | null = null;

  // Computed signals for public access
  public readonly user = computed(() => this.authState().user);
  public readonly isAuthenticated = computed(() => this.authState().isAuthenticated);
  public readonly isLoading = computed(() => this.authState().isLoading);
  public readonly error = computed(() => this.authState().error);

  constructor() {
    this.clearSessionStorageTokens();
  }

    /**
   * Login user with email and password
   * @param credentials - Login credentials
   */
  async login(credentials: LoginRequest): Promise<void> {
    this.updateLoading(true);
    this.clearError();

    try {
      const response = await firstValueFrom(this.api.post<AuthResponse>(AUTH_ENDPOINTS.LOGIN, credentials));

      if (response?.success && response.data) {
        this.setTokens(response.data.accessToken, response.data.refreshToken);
        this.updateUser(response.data.user);
        this.updateAuthState(true);
      } else {
        const friendly = response?.error || 'Correo o contraseña incorrectos';
        this.setError(friendly);
        throw new Error(friendly);
      }
    } catch (error: unknown) {
      const friendly = this.getLoginErrorMessage(error);
      this.setError(friendly);
      throw new Error(friendly); // Re-throw to let component handle it
    } finally {
      this.updateLoading(false);
    }
  }

  private getLoginErrorMessage(error: unknown): string {
    const apiError = error as ApiThrownError | undefined;
    const status = apiError?.status;
    const message = (apiError?.message || '').toLowerCase();

    if (apiError?.userMessage && status !== 401 && status !== 403) {
      return apiError.userMessage;
    }

    if (status === 401 || status === 403) {
      return 'Correo o contraseña incorrectos';
    }

    if (status === 0) {
      if (message.includes('cert') || message.includes('ssl') || message.includes('err_cert')) {
        return 'No se pudo establecer una conexión segura con el servidor. Verifica el certificado SSL del API.';
      }
      return 'No se pudo conectar con el servidor. Verifica tu conexión y la URL del API.';
    }

    if (status && status >= 500) {
      return 'Error del servidor. Inténtalo más tarde.';
    }

    return apiError?.message || 'No se pudo iniciar sesión. Inténtalo de nuevo.';
  }

  /**
   * Register new user
   * @param userData - Registration data
   */
  async register(userData: RegisterRequest): Promise<RegisterResponse> {
    this.updateLoading(true);
    this.clearError();

    try {
      const response = await firstValueFrom(this.api.post<RegisterResponse>(AUTH_ENDPOINTS.REGISTER, userData));

      if (response?.success && response.data) {
        // Registration successful, but no tokens provided
        // User needs to login separately
        return response.data;
      } else {
        this.setError(response?.error || 'Registration failed');
        throw new Error(response?.error || 'Registration failed');
      }
    } catch (error: unknown) {
      // Prefer specific validation feedback if available
      const apiError = error as ApiThrownError | undefined;
      let errorMessage = apiError?.message || 'Registration failed';
      const issues = apiError?.issues as ValidationIssue[] | undefined;

      if (Array.isArray(issues) && issues.length > 0) {
        // If the only issue is email invalid, show a friendly localized message
        const emailIssue = issues.find(i => Array.isArray(i?.path) && i.path.includes('email'));
        if (emailIssue && (emailIssue.validation === 'email' || emailIssue.code === 'invalid_string')) {
          errorMessage = 'Ingresa un email válido';
        } else {
          errorMessage = 'Hay errores en el formulario';
        }
      }

      this.setError(errorMessage);
      const registerError = new Error(errorMessage) as Error & ApiThrownError;
      registerError.isApiError = apiError?.isApiError;
      registerError.status = apiError?.status;
      registerError.userMessage = apiError?.userMessage;
      registerError.issues = issues;
      throw registerError;
    } finally {
      this.updateLoading(false);
    }
  }

  /**
   * Logout current user
   */
  async logout(): Promise<void> {
    this.updateLoading(true);

    try {
      const token = this.getToken();
      const headers = token ? this.api.createAuthHeader(token) : undefined;
      await firstValueFrom(this.api.post<MessageResponse>(AUTH_ENDPOINTS.LOGOUT, {}, headers));
    } catch (error: unknown) {
      // Continue with logout even if API call fails
      console.warn('Logout API call failed:', error);
    } finally {
      this.clearAuthState();
      this.updateLoading(false);
    }
  }

  /**
   * Refresh authentication token
   */
  async refreshToken(): Promise<boolean> {
    try {
      const refreshToken = this.getRefreshToken();
      if (!refreshToken) {
        throw new Error('No refresh token available');
      }

      const response = await firstValueFrom(this.api.post<AuthResponse>(AUTH_ENDPOINTS.REFRESH_TOKEN, { refreshToken }));

      if (response?.success && response.data) {
        this.setTokens(response.data.accessToken, response.data.refreshToken);
        this.updateUser(response.data.user);
        this.updateAuthState(true);
        return true;
      }
      return false;
    } catch (error: unknown) {
      this.clearAuthState();
      return false;
    }
  }

  /**
   * Get current user profile
   */
  async getProfile(): Promise<User | null> {
    this.updateLoading(true);

    try {
      const token = this.getToken();
      const headers = token ? this.api.createAuthHeader(token) : undefined;
      const response = await firstValueFrom(this.api.get<UserProfileDto>(USER_ENDPOINTS.PROFILE, undefined, headers));

      if (response?.data) {
        const mappedUser = this.mapProfile(response.data);
        this.updateUser(mappedUser);
        return mappedUser;
      }
    } catch (error: unknown) {
      const apiError = error as ApiThrownError | undefined;
      this.setError(apiError?.message || 'Failed to load profile');
    } finally {
      this.updateLoading(false);
    }
    return null;
  }

  async updateProfileName(firstName: string, lastName: string): Promise<User> {
    const userId = this.user()?.id;
    const response = await firstValueFrom(
      this.api.put<UserProfileDto>(USER_ENDPOINTS.PROFILE, { firstName, lastName })
    );
    const profile = response.data;
    if (!response.success || !profile || !userId || profile.id !== userId || this.user()?.id !== userId) {
      throw new Error('Profile update could not be confirmed');
    }

    const user = this.mapProfile(profile);
    this.updateUser(user);
    return user;
  }

  private mapProfile(profile: UserProfileDto): User {
    return {
      ...profile,
      name: `${profile.firstName ?? ''} ${profile.lastName ?? ''}`.trim() || profile.email
    };
  }

  /**
   * Ensure user profile is loaded exactly once.
   * If already loaded or loading, reuse the existing state/promise.
   */
  ensureProfile(): Promise<void> {
    // If we already have a user, nothing to do
    if (this.user()) {
      return Promise.resolve();
    }
    // Reuse in-flight load if any
    if (this.profileLoadPromise) {
      return this.profileLoadPromise;
    }
    // Kick off load and cache promise
    this.profileLoadPromise = this.getProfile()
      .then(() => undefined)
      .finally(() => {
        this.profileLoadPromise = null;
      });
    return this.profileLoadPromise;
  }

  /**
   * Validate the persisted session before route guards make navigation decisions.
   */
  ensureSession(): Promise<boolean> {
    if (this.isAuthenticated()) {
      return Promise.resolve(true);
    }

    if (!this.authStatusPromise) {
      this.authStatusPromise = this.checkAuthStatus().finally(() => {
        this.authStatusPromise = null;
      });
    }

    return this.authStatusPromise;
  }

  /**
   * Reset password with token
   * @param resetData - Reset password data with token and new password
   */
  async resetPassword(resetData: ResetPasswordRequest): Promise<void> {
    this.updateLoading(true);
    this.clearError();

    try {
      const response = await firstValueFrom(this.api.post<MessageResponse>(AUTH_ENDPOINTS.RESET_PASSWORD, resetData));

      if (!response?.success) {
        this.setError(response?.error || 'Password reset failed');
      }
    } catch (error: unknown) {
      const apiError = error as ApiThrownError | undefined;
      this.setError(apiError?.message || 'Password reset failed');
    } finally {
      this.updateLoading(false);
    }
  }

  /**
   * Request password reset via email
   * @param email - User email address
   */
  async forgotPassword(email: string): Promise<void> {
    this.updateLoading(true);
    this.clearError();

    try {
      const requestData: ForgotPasswordRequest = { email };
      const response = await firstValueFrom(this.api.post<MessageResponse>(AUTH_ENDPOINTS.FORGOT_PASSWORD, requestData));

      if (!response?.success) {
        const apiError = response?.error as string | undefined;
        const isUserNotFound = apiError?.toLowerCase().includes('not found');
        // Treat "user not found" as success to avoid user enumeration
        if (!isUserNotFound) {
          this.setError(apiError || 'Failed to send reset email');
        }
      }
    } catch (error: unknown) {
      // If backend returns 404 for unknown email, treat as success
      const apiError = error as ApiThrownError | undefined;
      const status = apiError?.status;
      const message = apiError?.message?.toLowerCase();
      const isUserNotFound = message?.includes('not found');
      if (status !== 404 && !isUserNotFound) {
        this.setError(apiError?.message || 'Failed to send reset email');
      }
    } finally {
      this.updateLoading(false);
    }
  }

  // State management methods
  private updateUser(user: User): void {
    this.authState.update(state => ({ ...state, user }));
  }

  private updateAuthState(isAuthenticated: boolean): void {
    this.authState.update(state => ({ ...state, isAuthenticated }));
  }

  private updateLoading(isLoading: boolean): void {
    this.authState.update(state => ({ ...state, isLoading }));
  }

  private setError(error: string): void {
    this.authState.update(state => ({ ...state, error }));
  }

  public clearError(): void {
    this.authState.update(state => ({ ...state, error: null }));
  }

  private clearAuthState(): void {
    this.removeToken();
    this.authState.set(initialState);
  }

  /**
   * Check if user is authenticated on service initialization
   */
  private async checkAuthStatus(): Promise<boolean> {
    const refreshToken = this.getRefreshToken();
    if (!refreshToken) {
      this.clearAuthState();
      return false;
    }

    return this.refreshToken();
  }

  /**
   * Store authentication tokens in localStorage until logout or refresh expiration.
   * @param accessToken - JWT access token
   * @param refreshToken - JWT refresh token
   */
  private setTokens(accessToken: string, refreshToken: string): void {
    this.clearSessionStorageTokens();
    localStorage.setItem(STORAGE_KEYS.AUTH_TOKEN, accessToken);
    localStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, refreshToken);
  }

  /**
   * Get authentication token from persistent storage.
   */
  private getToken(): string | null {
    return localStorage.getItem(STORAGE_KEYS.AUTH_TOKEN);
  }

  /**
   * Get refresh token from persistent storage.
   */
  private getRefreshToken(): string | null {
    return localStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN);
  }

  /**
   * Remove authentication tokens from both storage types
   */
  private removeToken(): void {
    this.clearSessionStorageTokens();
    localStorage.removeItem(STORAGE_KEYS.AUTH_TOKEN);
    localStorage.removeItem(STORAGE_KEYS.REFRESH_TOKEN);
  }

  private clearSessionStorageTokens(): void {
    sessionStorage.removeItem(STORAGE_KEYS.AUTH_TOKEN);
    sessionStorage.removeItem(STORAGE_KEYS.REFRESH_TOKEN);
  }

}
