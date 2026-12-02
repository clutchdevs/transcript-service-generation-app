import { ComponentFixture, TestBed } from '@angular/core/testing';

import { UserMenu } from './user-menu';

describe('UserMenu', () => {
  let component: UserMenu;
  let fixture: ComponentFixture<UserMenu>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [UserMenu]
    })
    .compileComponents();

    fixture = TestBed.createComponent(UserMenu);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('focuses the real menu buttons, handles arrows and returns focus on Escape', async () => {
    component.menuToggle.subscribe(() => fixture.componentRef.setInput('isOpen', !component.isOpen));
    const trigger = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    const key = (element: HTMLElement, name: string) =>
      element.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));

    trigger.focus();
    key(trigger, 'ArrowDown');
    fixture.detectChanges();
    await fixture.whenStable();
    const items = fixture.nativeElement.querySelectorAll('[role="menuitem"]');
    expect(items).toHaveLength(3);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(items[0]);
    key(items[0], 'ArrowDown');
    expect(document.activeElement).toBe(items[1]);
    key(items[1], 'Escape');
    fixture.detectChanges();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(fixture.nativeElement.querySelector('[role="menu"]').hasAttribute('inert')).toBe(true);
    expect(document.activeElement).toBe(trigger);
  });
});
