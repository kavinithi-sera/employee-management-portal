import { HttpErrorResponse, HttpHandlerFn, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from '../../features/auth/services/auth';
import { SKIP_AUTH } from '../../features/auth/auth-context';

export const authInterceptor:
  HttpInterceptorFn = (
    request,
    next
  ) => {

    const authService =
      inject(AuthService);

    const router =
      inject(Router);


    /*
     * Login, refresh and logout requests use
     * SKIP_AUTH because they must not contain
     * the access token or start another refresh.
     */
    const skipAuth =
      request.context.get(SKIP_AUTH);


    /*
     * Add the current access token unless the
     * request explicitly skips authentication.
     */
    const authenticatedRequest =
      skipAuth
        ? request
        : addAccessToken(
            request,
            authService.getToken()
          );


    return next(
      authenticatedRequest
    ).pipe(

      catchError(
        (error: HttpErrorResponse) => {

          /*
           * Refresh only when:
           *
           * 1. The backend returns 401.
           * 2. This is not a login, refresh or
           *    logout request.
           * 3. An access token currently exists.
           */
          if (
            error.status !== 401 ||
            skipAuth ||
            !authService.getToken()
          ) {

            return throwError(
              () => error
            );
          }


          /*
           * The access token probably expired.
           *
           * Ask the backend for a new access token
           * using the HttpOnly refresh-token cookie.
           */
          return authService
            .refreshToken()
            .pipe(

              /*
               * This catchError handles only a failed
               * refresh request.
               */
              catchError(
                refreshError => {

                  authService.forceLogout();

                  void router.navigate(
                    ['/login'],
                    {
                      queryParams: {
                        sessionExpired: true
                      }
                    }
                  );

                  return throwError(
                    () => refreshError
                  );
                }
              ),


              /*
               * Refresh succeeded.
               *
               * Clone the original request, attach
               * the new access token and retry it.
               */
              switchMap(() => {

                const retryRequest =
                  addAccessToken(
                    request,
                    authService.getToken()
                  );

                return next(
                  retryRequest
                );
              })
            );
        }
      )
    );
  };


function addAccessToken(
  request: HttpRequest<unknown>,
  token: string | null
): HttpRequest<unknown> {

  if (!token) {

    return request;
  }


  return request.clone({

    setHeaders: {

      Authorization:
        `Bearer ${token}`
    }
  });
}