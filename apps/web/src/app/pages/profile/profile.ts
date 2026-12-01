import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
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
