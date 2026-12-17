// Shared by the component tests: the providers every page needs (MUI theme + translations).
// `lang` goes to I18nProvider as is — leave it out to let the provider pick the language itself
// (saved cookie, then the default), as a real visit does.
import { render } from '@testing-library/react';
import { ThemeProvider } from '@mui/material/styles';
import { buildTheme } from '@/lib/theme';
import { I18nProvider } from '@/i18n/I18nProvider';

export const withProviders = (ui, { lang, mode = 'light' } = {}) => (
  <ThemeProvider theme={buildTheme(mode)}>
    <I18nProvider initialLang={lang}>{ui}</I18nProvider>
  </ThemeProvider>
);

export const renderWithProviders = (ui, options) => render(withProviders(ui, options));
