// Hospital inventory page: lists every blood type for the signed-in hospital, adjusts stock one
// unit at a time, sets exact totals from the dialog, and filters by search text.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ThemeProvider } from '@mui/material/styles';
import axios from 'axios';
import { buildTheme } from '@/lib/theme';
import { I18nProvider } from '@/i18n/I18nProvider';
import HospitalInventory from './page';

jest.mock('axios');
jest.mock('@/store/AuthContext', () => ({
  useAuth: () => ({ staff: { hospitalId: 'h1' }, token: 'tok' }),
}));

const ROWS = [
  { bloodType: 'O+', units: 25, minUnits: 10, status: 'adequate', lastUpdated: '2026-12-01T00:00:00Z' },
  { bloodType: 'A+', units: 5, minUnits: 10, status: 'critical', lastUpdated: '2026-12-01T00:00:00Z' },
];

const renderInventory = () => render(
  <ThemeProvider theme={buildTheme('light')}>
    <I18nProvider initialLang="en"><HospitalInventory /></I18nProvider>
  </ThemeProvider>,
);

// Renders and waits for the stock list to load (O+ shows 25 units).
const renderPage = async () => {
  renderInventory();
  await screen.findByText('25');
};

const rowOf = (type) => screen.getAllByRole('row').find((r) => within(r).queryByText(type, { exact: true }));

beforeEach(() => {
  jest.resetAllMocks();
  axios.get.mockResolvedValue({ data: ROWS });
});

it('loads only this hospital’s stock and shows all 8 blood types', async () => {
  await renderPage();
  expect(axios.get).toHaveBeenCalledWith(expect.stringContaining('/api/inventory?hospital=h1'));
  ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].forEach((type) => expect(rowOf(type)).toBeTruthy());
  expect(within(rowOf('B-')).getByText('Not tracked yet')).toBeTruthy();
  expect(screen.getByText('2 of 8 types tracked')).toBeTruthy();
});

it('adds one unit with the + button and updates the row in place', async () => {
  axios.patch.mockResolvedValue({ data: { ...ROWS[1], units: 6 } });
  await renderPage();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add one A+ unit' })); });
  expect(axios.patch).toHaveBeenCalledWith(
    expect.stringContaining('/api/inventory/A%2B/adjust'), { delta: 1 }, { headers: { Authorization: 'Bearer tok' } },
  );
  await waitFor(() => expect(within(rowOf('A+')).getByText('6')).toBeTruthy());
});

it('cannot remove a unit from an empty blood type', async () => {
  await renderPage();
  expect(screen.getByRole('button', { name: 'Remove one B- unit' }).disabled).toBe(true);
  expect(screen.getByRole('button', { name: 'Remove one O+ unit' }).disabled).toBe(false);
});

it('sets an exact total from the dialog', async () => {
  axios.put.mockResolvedValue({ data: { ...ROWS[0], units: 40 } });
  await renderPage();
  fireEvent.click(screen.getByRole('button', { name: 'Set O+ quantity' }));
  const input = screen.getByLabelText('Total units in stock');
  fireEvent.change(input, { target: { value: '40' } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save' })); });
  expect(axios.put).toHaveBeenCalledWith(
    expect.stringContaining('/api/inventory/O%2B'), { units: 40 }, expect.anything(),
  );
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(within(rowOf('O+')).getByText('40')).toBeTruthy());
});

it('keeps Save disabled for an invalid amount', async () => {
  await renderPage();
  fireEvent.click(screen.getByRole('button', { name: 'Add Blood Units' }));
  const save = screen.getByRole('button', { name: 'Save' });
  expect(save.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Units to add'), { target: { value: '0' } });
  expect(save.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Units to add'), { target: { value: '3' } });
  expect(save.disabled).toBe(false);
});

it('shows the server’s error when an update fails', async () => {
  axios.patch.mockRejectedValue({ response: { data: { message: 'Stock cannot go below zero' } } });
  await renderPage();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Remove one A+ unit' })); });
  expect(screen.getByRole('alert').textContent).toBe('Stock cannot go below zero');
  expect(within(rowOf('A+')).getByText('5')).toBeTruthy();
});

it('filters rows by the search box', async () => {
  await renderPage();
  fireEvent.change(screen.getByPlaceholderText('Search blood type (e.g. O+)'), { target: { value: 'ab' } });
  expect(rowOf('AB+')).toBeTruthy();
  expect(rowOf('O+')).toBeUndefined();
});

it('shows a load error when the list cannot be fetched', async () => {
  axios.get.mockRejectedValue(new Error('network'));
  renderInventory();
  expect(await screen.findByText('Failed to load inventory.')).toBeTruthy();
});
