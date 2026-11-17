// Donor registration form: problems show next to their own field, sections tick off as they're
// filled in, and blood types can be picked with the arrow keys.
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@mui/material/styles';
import { buildTheme } from '@/lib/theme';
import { UserAuthProvider } from '@/store/UserAuthContext';
import { I18nProvider } from '@/i18n/I18nProvider';
import { localToday } from '@/lib/format';
import DonatePage from './page';

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn() }), usePathname: () => '/donate' }));
// eslint-disable-next-line @next/next/no-img-element
jest.mock('next/image', () => function Img() { return <img alt="" />; });

const renderPage = () => render(
  <ThemeProvider theme={buildTheme('light')}>
    <I18nProvider initialLang="en"><UserAuthProvider><DonatePage /></UserAuthProvider></I18nProvider>
  </ThemeProvider>,
);
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Register as Donor' }));

beforeEach(() => { localStorage.clear(); global.fetch = jest.fn(); });

it('shows every problem next to its field and focuses the first one', () => {
  renderPage();
  submit();
  expect(screen.getByText('Please select your blood type.')).toBeTruthy();
  expect(screen.getByText('Full name is required.')).toBeTruthy();
  expect(screen.getByText('Location / city is required.')).toBeTruthy();
  expect(screen.getByText('Please confirm that you meet the donation eligibility criteria.')).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole('radio', { name: /A\+/ }));
  expect(global.fetch).not.toHaveBeenCalled();
});

it('clears a field’s message once it is fixed and marks the section done', () => {
  renderPage();
  submit();
  fireEvent.click(screen.getByRole('radio', { name: /O-/ }));
  expect(screen.queryByText('Please select your blood type.')).toBeNull();
  expect(screen.getAllByText('Done').length).toBe(1);
});

it('checks the phone format when leaving the field', () => {
  renderPage();
  const phone = screen.getByLabelText(/Phone Number/);
  fireEvent.change(phone, { target: { value: '12345' } });
  fireEvent.blur(phone);
  expect(screen.getByText(/starts with 0 and has 10 or 11 digits/)).toBeTruthy();
});

it('moves through blood types with the arrow keys', () => {
  renderPage();
  const first = screen.getByRole('radio', { name: /A\+/ });
  fireEvent.keyDown(first, { key: 'ArrowRight' });
  expect(screen.getByRole('radio', { name: /A-/ }).getAttribute('aria-checked')).toBe('true');
});

it('notes when the last donation was under 3 months ago', () => {
  renderPage();
  fireEvent.change(screen.getByLabelText(/Last Donation Date/), { target: { value: localToday() } });
  expect(screen.getByText(/less than 3 months ago/)).toBeTruthy();
});
