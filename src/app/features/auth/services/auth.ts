import {
  Injectable,
  computed,
  signal
} from '@angular/core';

import {
  HttpClient
} from '@angular/common/http';

import {
  Observable,
  catchError,
  finalize,
  map,
  of,
  shareReplay,
  tap
} from 'rxjs';

import {
  AuthResponse
} from '../models/auth-response.model';

import {
  LoginRequest
} from '../models/login-request.model';

import {
  User
} from '../models/user.model';

import {
  skipAuthContext
} from '../auth-context';


@Injectable({
  providedIn: 'root'
})
export class AuthService {

  private readonly authUrl =
    '/api/auth';


  // --------------------------------------------------
  // ACCESS TOKEN
  // --------------------------------------------------

  /*
   * Access token is stored only in Angular memory.
   *
   * We are no longer storing the JWT in localStorage.
   */
  private readonly token =
    signal<string | null>(null);


  // --------------------------------------------------
  // CURRENT USER
  // --------------------------------------------------

  private readonly currentUserSignal =
    signal<User | null>(null);


  readonly currentUser =
    this.currentUserSignal.asReadonly();


  // --------------------------------------------------
  // LOGIN STATE
  // --------------------------------------------------

  readonly isLoggedIn =
    computed(
      () => this.token() !== null
    );


  readonly isAdmin =
    computed(
      () =>
        this.currentUserSignal()?.role ===
        'Admin'
    );


  // --------------------------------------------------
  // DISPLAY NAME
  // --------------------------------------------------

  readonly displayName =
    computed(() => {

      const name =
        this.currentUserSignal()?.name ?? '';

      if (!name.trim()) {
        return '';
      }

      return name
        .trim()
        .split(' ')[0];
    });


  // --------------------------------------------------
  // REFRESH REQUEST
  // --------------------------------------------------

  /*
   * Holds an active refresh request.
   *
   * This prevents multiple simultaneous 401 responses
   * from creating multiple refresh calls.
   */
  private refreshRequest$:
    Observable<AuthResponse> | null = null;


  constructor(
    private http: HttpClient
  ) {}


  // --------------------------------------------------
  // LOGIN
  // --------------------------------------------------

  login(
    credentials: LoginRequest
  ): Observable<AuthResponse> {

    return this.http.post<AuthResponse>(
      `${this.authUrl}/login`,
      credentials,
      {
        /*
         * Allows the browser to receive/send
         * the HttpOnly refresh-token cookie.
         */
        withCredentials: true,

        /*
         * Login must not trigger automatic refresh.
         */
        context: skipAuthContext()
      }
    ).pipe(

      tap(response => {
        this.saveSession(response);
      })

    );
  }


  // --------------------------------------------------
  // SAVE SESSION
  // --------------------------------------------------

  private saveSession(
    response: AuthResponse
  ): void {

    this.token.set(
      response.accessToken
    );

    this.currentUserSignal.set(
      response.user
    );
  }


  // --------------------------------------------------
  // GET TOKEN
  // --------------------------------------------------

  /*
   * Keep this method because your existing
   * interceptor probably already calls getToken().
   */
  getToken(): string | null {

    return this.token();
  }


  /*
   * New clearer method.
   *
   * We can use this later without breaking
   * existing getToken() calls.
   */
  getAccessToken(): string | null {

    return this.token();
  }


  // --------------------------------------------------
  // REFRESH TOKEN
  // --------------------------------------------------

  refreshToken():
    Observable<AuthResponse> {

    /*
     * If refresh is already happening,
     * reuse the same request.
     */
    if (this.refreshRequest$) {

      return this.refreshRequest$;
    }


    const request$ =
      this.http.post<AuthResponse>(
        `${this.authUrl}/refresh`,
        {},
        {
          withCredentials: true,

          /*
           * The refresh request itself must not
           * cause another refresh.
           */
          context: skipAuthContext()
        }
      ).pipe(

        tap(response => {

          this.saveSession(response);

        }),


        /*
         * When the HTTP request finishes,
         * allow a future refresh request.
         */
        finalize(() => {

          this.refreshRequest$ = null;

        }),


        /*
         * If several API requests receive 401
         * simultaneously, they share this response.
         */
        shareReplay({
          bufferSize: 1,
          refCount: false
        })

      );


    this.refreshRequest$ =
      request$;


    return request$;
  }


  // --------------------------------------------------
  // RESTORE SESSION
  // --------------------------------------------------

  /*
   * Called when Angular starts.
   *
   * Example:
   *
   * User logged in
   *      ↓
   * presses F5
   *      ↓
   * Angular memory disappears
   *      ↓
   * refresh cookie still exists
   *      ↓
   * obtain new access token
   */
  restoreSession():
    Observable<boolean> {

    return this.refreshToken().pipe(

      map(() => true),

      catchError(() => {

        this.clearSession();

        return of(false);

      })

    );
  }


  // --------------------------------------------------
  // LOGOUT
  // --------------------------------------------------

  logout(): Observable<void> {

    return this.http.post<void>(
      `${this.authUrl}/logout`,
      {},
      {
        withCredentials: true,

        context: skipAuthContext()
      }
    ).pipe(

      /*
       * Clear Angular authentication state
       * even if the server logout fails.
       */
      finalize(() => {

        this.clearSession();

      })

    );
  }


  // --------------------------------------------------
  // FORCE LOGOUT
  // --------------------------------------------------

  /*
   * Used by the interceptor when refresh fails.
   */
  forceLogout(): void {

    this.clearSession();
  }


  // --------------------------------------------------
  // CLEAR SESSION
  // --------------------------------------------------

  private clearSession(): void {

    this.token.set(null);

    this.currentUserSignal.set(null);
  }

  getProfile(): Observable<User> {
    return this.http.get<User>(
      `${this.authUrl}/profile`
    );
  }

  testAdminAccess():
    Observable<{ message: string }> {

    return this.http.delete<{
      message: string
    }>(
      `${this.authUrl}/admin-test`
    );

  }


}