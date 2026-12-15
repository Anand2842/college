// The 9 official ORP-5 conference themes, in the order shown on /themes.
// Forms show these and the server only accepts these, so a paper is always
// stored under exactly the theme the author picked.
export const CONFERENCE_THEMES = [
    'Organic and Natural Rice Production Systems – Current Status',
    'Innovations and Emerging Technologies in Organic Rice Production Systems',
    'Natural Farming Models for Sustainable Rice Production',
    'Climate Change Adaptation and Carbon-Neutral Rice Production Systems',
    'Soil, Water and Plant Health Management',
    'Food Quality, Nutrition and Human Health',
    'AI-Driven Mechanization and Digital Intelligence for Organic Rice Production Systems',
    'Scaling, Value Chains, and Market Opportunities',
    'Policy, Institutions, and Capacity Building-Youth & Farmers Perspectives',
] as const;

export function isConferenceTheme(value: unknown): value is string {
    return typeof value === 'string' && (CONFERENCE_THEMES as readonly string[]).includes(value);
}

// "Theme 3: Natural Farming Models ..." for dropdown labels.
export function themeLabel(theme: string): string {
    const i = (CONFERENCE_THEMES as readonly string[]).indexOf(theme);
    return i >= 0 ? `Theme ${i + 1}: ${theme}` : theme;
}
