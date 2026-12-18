import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { OptionChoice, OptionGroup } from '../option.model';
import { OptionSheet } from './option-sheet';

const choice = (id: number, name: string, extraPrice = 0, soldOut = false): OptionChoice => ({
  id, name, extraPrice, sortOrder: id, available: !soldOut, soldOut, inventoryItemId: null, unitsPerSale: 1, active: true,
});
const SABOR: OptionGroup = {
  id: 1, name: 'Sabor', required: true, multiple: false, minSelect: 1, maxSelect: 1, sortOrder: 1, active: true,
  choices: [choice(1, 'Coca-Cola'), choice(2, 'Manzana', 1000), choice(3, 'Uva', 0, true)],
};
const PRODUCT = { name: 'Gaseosa personal', price: 3000, optionGroups: [SABOR] };

describe('OptionSheet', () => {
  let fixture: ComponentFixture<OptionSheet>;
  const confirmed = vi.fn();
  const $ = (s: string) => document.querySelector<HTMLElement>(s);
  const all = (s: string) => Array.from(document.querySelectorAll<HTMLButtonElement>(s));

  function create(ids: number[] = []): void {
    fixture = TestBed.createComponent(OptionSheet);
    fixture.componentRef.setInput('product', PRODUCT);
    fixture.componentRef.setInput('initialOptionIds', ids);
    fixture.componentInstance.confirmed.subscribe(confirmed);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  }
  afterEach(() => {
    fixture.nativeElement.remove();
    document.body.classList.remove('scroll-locked');
    vi.clearAllMocks();
  });

  it('disables Agregar and names what is missing until a required option is chosen', () => {
    create();
    expect($('[data-testid="option-confirm"]')!.hasAttribute('disabled')).toBe(true);
    expect($('[data-testid="option-missing"]')!.textContent).toContain('Elige sabor');
    all('[data-testid="option-choice"]')[0].click();
    fixture.detectChanges();
    expect($('[data-testid="option-confirm"]')!.hasAttribute('disabled')).toBe(false);
    expect($('[data-testid="option-missing"]')).toBeNull();
  });

  it('uses radio semantics and disables sold-out choices with the Agotado label', () => {
    create();
    expect($('[role="radiogroup"]')).not.toBeNull();
    const choices = all('[data-testid="option-choice"]');
    expect(choices.map((c) => c.getAttribute('role'))).toEqual(['radio', 'radio', 'radio']);
    expect(choices[2].disabled).toBe(true);
    expect(choices[2].textContent).toContain('Agotado');
    choices[0].click();
    choices[1].click();
    fixture.detectChanges();
    expect(all('[data-testid="option-choice"]').map((c) => c.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false']);
  });

  it('shows surcharges and the live line price for the chosen quantity', () => {
    create();
    expect($('[data-testid="option-surcharge"]')!.textContent).toMatch(/\+ \$\s?1\.000/);
    all('[data-testid="option-choice"]')[1].click();
    $('[data-testid="option-qty-plus"]')!.click();
    fixture.detectChanges();
    expect($('[data-testid="option-line-price"]')!.textContent).toMatch(/8\.000/);
    $('[data-testid="option-confirm"]')!.click();
    expect(confirmed).toHaveBeenCalledWith({
      options: [{ id: 2, groupName: 'Sabor', name: 'Manzana', extraPrice: 1000 }],
      quantity: 2,
      note: '',
    });
  });

  it('preselects the options of the line being edited', () => {
    create([2]);
    expect(all('[data-testid="option-choice"]')[1].getAttribute('aria-checked')).toBe('true');
    expect($('[data-testid="option-confirm"]')!.hasAttribute('disabled')).toBe(false);
  });

  it('renders checkbox semantics for multiple groups', () => {
    fixture = TestBed.createComponent(OptionSheet);
    fixture.componentRef.setInput('product', { ...PRODUCT, optionGroups: [{ ...SABOR, multiple: true, maxSelect: 2 }] });
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    expect(all('[data-testid="option-choice"]')[0].getAttribute('role')).toBe('checkbox');
    all('[data-testid="option-choice"]')[0].click();
    all('[data-testid="option-choice"]')[1].click();
    fixture.detectChanges();
    expect(all('[data-testid="option-choice"]').filter((c) => c.getAttribute('aria-checked') === 'true')).toHaveLength(2);
  });
});
