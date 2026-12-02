import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Auth, User } from '../../../../core/services/auth/auth';
import { Avatar } from '../../../../shared/components/ui/avatar/avatar';
import { Button } from '../../../../shared/components/ui/button/button';
import { InputComponent } from '../../../../shared/components/ui/input/input';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [Avatar, Button, InputComponent],
  templateUrl: './profile.html',
  styleUrl: './profile.scss'
})
export class Profile implements OnInit {
  private readonly auth = inject(Auth);
  private readonly confirmedProfile = signal<User | null>(null);

  readonly user = this.confirmedProfile.asReadonly();
  readonly firstName = signal('');
  readonly lastName = signal('');
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly loadError = signal(false);
  readonly saveError = signal(false);
  readonly saved = signal(false);
  readonly submitted = signal(false);
  readonly hasChanges = computed(() => {
    const profile = this.user();
    return !!profile && (
      this.firstName().trim() !== (profile.firstName ?? '') ||
      this.lastName().trim() !== (profile.lastName ?? '')
    );
  });
  readonly firstNameError = computed(() => this.submitted() ? this.nameError(this.firstName(), 'el nombre') : '');
  readonly lastNameError = computed(() => this.submitted() ? this.nameError(this.lastName(), 'el apellido') : '');

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(false);
    try {
      const user = await this.auth.getProfile();
      if (!user) {
        this.loadError.set(true);
        return;
      }
      this.confirmedProfile.set(user);
      this.cancel();
    } finally {
      this.loading.set(false);
    }
  }

  cancel(): void {
    const profile = this.user();
    this.firstName.set(profile?.firstName ?? '');
    this.lastName.set(profile?.lastName ?? '');
    this.submitted.set(false);
    this.saveError.set(false);
    this.saved.set(false);
  }

  async save(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.hasChanges() || this.saving()) return;

    this.submitted.set(true);
    this.saved.set(false);
    this.saveError.set(false);
    if (this.firstNameError() || this.lastNameError()) return;

    this.saving.set(true);
    try {
      const profile = await this.auth.updateProfileName(this.firstName().trim(), this.lastName().trim());
      this.confirmedProfile.set(profile);
      this.cancel();
      this.saved.set(true);
    } catch {
      this.saveError.set(true);
    } finally {
      this.saving.set(false);
    }
  }

  private nameError(value: string, field: string): string {
    const length = value.trim().length;
    if (!length) return 'Ingresá ' + field + '.';
    if (length > 100) return 'Usá hasta 100 caracteres.';
    return '';
  }
}
