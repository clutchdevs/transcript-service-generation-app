import { Component, Input, Output, EventEmitter, HostListener, ViewChild, ElementRef, OnChanges, SimpleChanges } from '@angular/core';
import { User } from '../../../../../core/services/auth/auth';
import { Avatar } from '../../../../../shared/components/ui/avatar/avatar';
import { Button } from '../../../../../shared/components/ui/button/button';

@Component({
  selector: 'app-user-menu',
  standalone: true,
  imports: [Avatar, Button],
  templateUrl: './user-menu.html',
  styleUrl: './user-menu.scss'
})
export class UserMenu implements OnChanges {
  @Input() user: User | null = null;
  @Input() isOpen = false;

  @Output() logout = new EventEmitter<void>();
  @Output() menuToggle = new EventEmitter<void>();
  @Output() profileClick = new EventEmitter<void>();
  @Output() settingsClick = new EventEmitter<void>();

  @ViewChild('menuButton', { read: ElementRef }) private menuButton?: ElementRef<HTMLElement>;
  @ViewChild('dropdown', { static: true }) private dropdown?: ElementRef<HTMLDivElement>;
  private focusLastOnOpen = false;

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['isOpen'] || !this.isOpen) return;

    const focusLast = this.focusLastOnOpen;
    this.focusLastOnOpen = false;
    queueMicrotask(() => {
      if (!this.isOpen || !this.dropdown?.nativeElement.isConnected) return;
      const items = this.menuItems();
      (focusLast ? items.at(-1) : items[0])?.focus();
    });
  }

  get userDisplayName(): string {
    return this.user?.name || this.user?.email?.split('@')[0] || 'Usuario';
  }

  get userEmail(): string {
    return this.user?.email || '';
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as Node;
    if (this.isOpen && !this.menuButton?.nativeElement.contains(target) && !this.dropdown?.nativeElement.contains(target)) {
      this.menuToggle.emit();
    }
  }

  onTriggerKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.isOpen) {
      event.preventDefault();
      this.menuToggle.emit();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const focusLast = event.key === 'ArrowUp';
    if (this.isOpen) {
      const items = this.menuItems();
      (focusLast ? items.at(-1) : items[0])?.focus();
    } else {
      this.focusLastOnOpen = focusLast;
      this.menuToggle.emit();
    }
  }

  onMenuKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
      }
      this.focusTrigger();
      this.menuToggle.emit();
      return;
    }

    const items = this.menuItems();
    const index = items.indexOf(event.target as HTMLButtonElement);
    if (index < 0) return;

    let next: number;
    switch (event.key) {
      case 'ArrowDown': next = (index + 1) % items.length; break;
      case 'ArrowUp': next = (index + items.length - 1) % items.length; break;
      case 'Home': next = 0; break;
      case 'End': next = items.length - 1; break;
      default: return;
    }

    event.preventDefault();
    items[next].focus();
  }

  onProfileClick(): void {
    this.focusTrigger();
    this.profileClick.emit();
  }

  onSettingsClick(): void {
    this.focusTrigger();
    this.settingsClick.emit();
  }

  onLogout(): void {
    this.focusTrigger();
    this.logout.emit();
  }

  private menuItems(): HTMLButtonElement[] {
    return Array.from(this.dropdown?.nativeElement.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]') ?? []);
  }

  private focusTrigger(): void {
    this.menuButton?.nativeElement.querySelector('button')?.focus();
  }
}
