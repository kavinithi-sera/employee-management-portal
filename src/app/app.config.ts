import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners
} from '@angular/core';

import {
  provideRouter
} from '@angular/router';

import {
  provideHttpClient,
  withInterceptors
} from '@angular/common/http';

import {
  routes
} from './app.routes';

import {
  authInterceptor
} from './core/interceptors/auth-interceptor';

import {
  errorInterceptor
} from './core/interceptors/error-interceptor';

import {
  AuthService
} from './features/auth/services/auth';


export const appConfig: ApplicationConfig = {

  providers: [

    provideBrowserGlobalErrorListeners(),

    provideRouter(routes),

    provideHttpClient(
      withInterceptors([
        authInterceptor,
        errorInterceptor
      ])
    ),

    /*
     * Restore the user's session whenever
     * Angular starts/restarts.
     *
     * Example:
     *
     * User logged in
     *      ↓
     * presses F5
     *      ↓
     * Angular memory is cleared
     *      ↓
     * restoreSession()
     *      ↓
     * HttpOnly refresh cookie is sent
     *      ↓
     * new access JWT is received
     */
    provideAppInitializer(() => {

      const authService =
        inject(AuthService);

      return authService.restoreSession();

    })

  ]
};