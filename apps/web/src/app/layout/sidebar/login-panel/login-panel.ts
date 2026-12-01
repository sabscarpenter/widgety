import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  output,
  viewChild,
} from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';

/**
 * Small window that slides out of the "Login" item of the sidebar.
 * Login and sign-up happen on Keycloak's pages (styled like Widgety).
 */
@Component({
  selector: 'app-login-panel',
  templateUrl: './login-panel.html',
  styleUrl: './login-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    // same opening animation as the profile window (styles.scss)
    class: 'px-window-open',
    role: 'dialog',
    'aria-labelledby': 'login-panel-title',
  },
})
export class LoginPanel implements AfterViewInit {
  protected readonly auth = inject(AuthService);
  readonly closed = output<void>();

  private readonly firstAction = viewChild.required<ElementRef<HTMLButtonElement>>('firstAction');

  ngAfterViewInit(): void {
    this.firstAction().nativeElement.focus();
  }
}
