import { Component } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatListModule } from '@angular/material/list';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { AuthService } from '../../features/auth/services/auth';

@Component({
  selector: 'app-layout',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatSidenavModule,
    MatToolbarModule,
    MatListModule,
    MatIconModule,
    MatButtonModule
  ],
  templateUrl: './layout.html',
  styleUrl: './layout.scss'
})
export class Layout {

  constructor(
    public authService: AuthService,
    private router: Router
  ) {}

  logout(): void {

    this.authService
      .logout()
      .subscribe({

        next: () => {

          void this.router.navigate([
            '/login'
          ]);

        },

        error: (error) => {

          console.error(
            'Logout failed:',
            error
          );

          /*
          * AuthService uses finalize(),
          * so the local session is already
          * cleared even if the backend
          * logout request fails.
          */
          void this.router.navigate([
            '/login'
          ]);

        }

      });

  }

}