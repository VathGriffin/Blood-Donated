'use client';
import { useEffect, useState } from 'react';
import { Fab, Zoom } from '@mui/material';
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp';
import { useT } from '@/i18n/I18nProvider';
import usePrefersReducedMotion from './usePrefersReducedMotion';

const SHOW_AFTER = 600; // px scrolled

/**
 * A small round button that appears after scrolling down and takes the page back to the top.
 * `bottom` lifts it above other floating buttons (the chat launcher on public pages).
 */
export default function BackToTop({ bottom = { xs: 16, sm: 24 } }) {
  const t = useT();
  const reduced = usePrefersReducedMotion();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let frame;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setVisible(window.scrollY > SHOW_AFTER));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame); };
  }, []);

  return (
    <Zoom in={visible} unmountOnExit timeout={reduced ? 0 : 200}>
      <Fab
        size="small"
        aria-label={t('common.backToTop')}
        onClick={() => window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })}
        sx={(theme) => ({
          position: 'fixed', right: { xs: 20, sm: 28 }, bottom, zIndex: theme.zIndex.speedDial,
          bgcolor: 'background.paper', color: 'primary.main', border: `1px solid ${theme.palette.divider}`,
          boxShadow: theme.custom.shadow.md,
          transition: `background-color ${theme.custom.motion.fast}, transform ${theme.custom.motion.fast}, box-shadow ${theme.custom.motion.fast}`,
          '&:hover': { bgcolor: 'background.paper', transform: 'translateY(-2px)', boxShadow: theme.custom.shadow.lg },
        })}
      >
        <KeyboardArrowUpIcon />
      </Fab>
    </Zoom>
  );
}
