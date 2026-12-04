import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { AuthService, type AccountAction } from '../../core/auth/auth.service';
import { PASSWORD_RULES } from '../../core/auth/password-rules';
import { ProfileStore, avatarSrc } from '../../core/profile/profile.store';
import { PageHeader } from '../../shared/page-header/page-header';

@Component({
  selector: 'app-profile-page',
  imports: [PageHeader, DatePipe, NgTemplateOutlet],
  templateUrl: './profile.html',
  styleUrl: './profile.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfilePage {
  protected readonly auth = inject(AuthService);
  protected readonly store = inject(ProfileStore);
  protected readonly avatarSrc = avatarSrc;

  protected readonly pickerOpen = signal(false);
  protected readonly saving = signal(false);
  protected readonly saveError = signal(false);

  /** PASSWORD window: the rules of the new password and the result of the change. */
  protected readonly rules = PASSWORD_RULES;
  protected readonly passwordResult = signal<AccountAction['status'] | null>(null);
  protected readonly resultText: Record<AccountAction['status'], string> = {
    success: 'PASSWORD CHANGED',
    cancelled: 'PASSWORD NOT CHANGED',
    error: '! THE PASSWORD WAS NOT CHANGED, TRY AGAIN',
  };

  constructor() {
    // back from Keycloak's page: the result is shown here once
    const action = this.auth.accountAction();
    if (action?.action === 'UPDATE_PASSWORD') {
      this.passwordResult.set(action.status);
      this.auth.accountAction.set(null);
    }
  }

  /** The new password is chosen on Keycloak's page: the app never sees passwords. */
  protected changePassword(): void {
    void this.auth.changePassword();
  }

  protected togglePicker(): void {
    this.pickerOpen.update((open) => !open);
  }

  protected chooseAvatar(id: string): void {
    if (this.saving() || id === this.store.profile()?.avatar) return;
    this.saving.set(true);
    this.saveError.set(false);
    this.store.setAvatar(id, (ok) => {
      this.saving.set(false);
      this.saveError.set(!ok);
    });
  }
}
