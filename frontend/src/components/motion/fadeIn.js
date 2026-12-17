// The quick opacity fade used when content swaps in place (tab panels, filtered lists). Give the
// element a `key` that changes with the content (e.g. the tab), so the animation plays again.
export const fadeInSx = (t) => ({ animation: `bl-fade-in ${t.custom.motion.base} both` });
