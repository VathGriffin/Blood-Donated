'use client';
import { useT } from '@/i18n/I18nProvider';
import { Box, CircularProgress, Skeleton } from '@mui/material';

// Placeholder blocks shaped like a dashboard page: a title, a row of KPI tiles and two cards.
function DashboardSkeleton() {
  return (
    <Box aria-hidden="true" sx={{ p: { xs: 2, md: 3 } }}>
      <Skeleton variant="text" width={220} height={40} />
      <Skeleton variant="text" width={320} sx={{ mb: 3, maxWidth: '80%' }} />
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', mb: 3 }}>
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} variant="rounded" height={104} sx={{ borderRadius: '14px' }} />)}
      </Box>
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '2fr 1fr' } }}>
        <Skeleton variant="rounded" height={280} sx={{ borderRadius: '14px' }} />
        <Skeleton variant="rounded" height={280} sx={{ borderRadius: '14px' }} />
      </Box>
    </Box>
  );
}

/**
 * Shown by route `loading.jsx` files while the next page loads: a thin bar along the top edge
 * right away, then — only if the wait goes past ~350ms, so quick navigations don't flicker —
 * a spinner, or with `variant="dashboard"` skeleton blocks shaped like a dashboard page.
 */
export default function RouteLoading({ minHeight = '60vh', variant = 'spinner' }) {
  const t = useT();
  return (
    <Box role="status" aria-label={t('common.loadingPage')} sx={{ minHeight, position: 'relative' }}>
      <Box
        sx={{
          position: 'fixed', top: 0, left: 0, right: 0, height: 3, zIndex: (t) => t.zIndex.modal + 1,
          overflow: 'hidden', pointerEvents: 'none',
        }}
      >
        <Box
          sx={{
            height: '100%', width: '100%', bgcolor: 'primary.main', transformOrigin: 'left',
            animation: 'bl-route-progress 1.1s ease-in-out infinite',
          }}
        />
      </Box>
      <Box sx={{ animation: 'bl-fade-in .25s ease .35s backwards' }}>
        {variant === 'dashboard' ? (
          <DashboardSkeleton />
        ) : (
          <Box sx={{ display: 'flex', justifyContent: 'center', pt: { xs: 12, md: 16 } }}>
            <CircularProgress size={28} thickness={4} />
          </Box>
        )}
      </Box>
    </Box>
  );
}
