// Shared motion helpers: counters land exactly on their value, reduced motion skips the animation,
// the back-to-top button appears after scrolling, and dashboards load with a skeleton.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { renderWithProviders } from '@/test-utils';
import CountUp from './CountUp';
import BackToTop from './BackToTop';
import RouteLoading from './RouteLoading';

// jest.setup.js answers every non-width media query with "matches", i.e. reduced motion is on.
// These helpers turn it off for the tests that check the animated path.
const realMatchMedia = window.matchMedia;
const motionAllowed = () => {
  window.matchMedia = (q) => ({ ...realMatchMedia(q), matches: q.includes('prefers-reduced-motion') ? false : realMatchMedia(q).matches });
};
afterEach(() => { window.matchMedia = realMatchMedia; jest.useRealTimers(); });

describe('CountUp', () => {
  it('shows the value straight away with reduced motion', () => {
    render(<CountUp value={42} />);
    expect(screen.getByText('42')).toBeTruthy();
  });

  it('counts up and lands exactly on the value', () => {
    motionAllowed();
    jest.useFakeTimers();
    render(<CountUp value={120} duration={300} />);
    expect(screen.getByText('0')).toBeTruthy();
    act(() => { jest.advanceTimersByTime(1000); });
    expect(screen.getByText('120')).toBeTruthy();
  });

  it('shows text as is and formats numbers', () => {
    const { rerender } = render(<CountUp value="—" />);
    expect(screen.getByText('—')).toBeTruthy();
    rerender(<CountUp value={1500} format={(n) => `${n} units`} />);
    expect(screen.getByText('1500 units')).toBeTruthy();
  });

  it('shows 0 until it is activated', () => {
    const { rerender } = render(<CountUp value={7} active={false} />);
    expect(screen.getByText('0')).toBeTruthy();
    rerender(<CountUp value={7} active />);
    expect(screen.getByText('7')).toBeTruthy();
  });
});

describe('BackToTop', () => {
  it('appears after scrolling down and scrolls back to the top', async () => {
    window.scrollTo = jest.fn();
    renderWithProviders(<BackToTop />, { lang: 'en' });
    expect(screen.queryByRole('button', { name: 'Back to top' })).toBeNull();
    Object.defineProperty(window, 'scrollY', { value: 900, configurable: true });
    fireEvent.scroll(window);
    fireEvent.click(await screen.findByRole('button', { name: 'Back to top' }));
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'auto' }); // reduced motion: no smooth scroll
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  });
});

describe('RouteLoading', () => {
  it('shows skeleton blocks for dashboards and a spinner elsewhere', () => {
    const { container, unmount } = renderWithProviders(<RouteLoading variant="dashboard" />, { lang: 'en' });
    expect(screen.getByRole('status', { name: 'Loading page' })).toBeTruthy();
    expect(container.querySelectorAll('.MuiSkeleton-root').length).toBeGreaterThan(4);
    unmount();
    renderWithProviders(<RouteLoading />, { lang: 'en' });
    expect(document.querySelector('.MuiCircularProgress-root')).toBeTruthy();
  });
});
