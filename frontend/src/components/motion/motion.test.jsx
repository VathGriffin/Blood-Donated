// Shared motion helpers: counters land exactly on their value, reduced motion skips the animation,
// the back-to-top button appears after scrolling, and dashboards load with a skeleton.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { renderWithProviders } from '@/test-utils';
import CountUp from './CountUp';
import BackToTop from './BackToTop';
import RouteLoading from './RouteLoading';

// Reduced motion is on by default here (as jest.setup.js's matchMedia answers); tests that check
// the animated path switch it off.
let mockReduced = true;
jest.mock('./usePrefersReducedMotion', () => ({ __esModule: true, default: () => mockReduced }));
const motionAllowed = () => { mockReduced = false; };
const setScroll = (y) => {
  Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
  Object.defineProperty(window, 'pageYOffset', { value: y, configurable: true });
};
afterEach(() => { mockReduced = true; jest.useRealTimers(); setScroll(0); });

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
    setScroll(900);
    fireEvent.scroll(window);
    fireEvent.click(await screen.findByRole('button', { name: 'Back to top' }));
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'auto' }); // reduced motion: no smooth scroll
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
