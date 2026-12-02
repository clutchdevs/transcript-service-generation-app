import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Auth } from '../../../../core/services/auth/auth';
import { Profile } from './profile';

describe('Profile', () => {
  const user = {
    id: '1',
    email: 'test@example.com',
    name: 'Ana Ruiz',
    firstName: 'Ana',
    lastName: 'Ruiz',
  };
  let fixture: ComponentFixture<Profile>;
  let auth: { getProfile: jest.Mock; updateProfileName: jest.Mock };

  beforeEach(async () => {
    auth = {
      getProfile: jest.fn().mockResolvedValue(user),
      updateProfileName: jest.fn().mockResolvedValue({
        ...user, name: 'Lucía Ruiz', firstName: 'Lucía'
      }),
    };
    await TestBed.configureTestingModule({
      imports: [Profile],
      providers: [{ provide: Auth, useValue: auth }]
    }).compileComponents();

    fixture = TestBed.createComponent(Profile);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  function typeName(value: string): void {
    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  }

  function click(label: string): void {
    const buttons = fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>;
    Array.from(buttons).find(button => button.textContent?.trim() === label)?.click();
  }

  it('displays the account email and updates only the editable name', async () => {
    expect(fixture.nativeElement.querySelector('dd').textContent).toBe(user.email);
    expect(fixture.nativeElement.querySelectorAll('input')).toHaveLength(2);
    typeName(' Lucía ');
    click('Guardar cambios');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(auth.updateProfileName).toHaveBeenCalledWith('Lucía', 'Ruiz');
    expect(fixture.nativeElement.textContent).toContain('Perfil actualizado.');
    expect(fixture.nativeElement.textContent).toContain('Lucía Ruiz');
  });

  it('keeps the draft after a rejected save and lets the user cancel it', async () => {
    auth.updateProfileName.mockRejectedValueOnce(new Error('Network error'));
    typeName('Lucía');
    click('Guardar cambios');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('No pudimos guardar');
    expect(fixture.nativeElement.querySelector('input').value).toBe('Lucía');
    click('Cancelar');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('input').value).toBe('Ana');
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
  });
});
