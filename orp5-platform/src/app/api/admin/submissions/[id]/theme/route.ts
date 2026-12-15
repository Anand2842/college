import { NextResponse, type NextRequest } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { isConferenceTheme } from '@/lib/conferenceThemes';

// Admin-only (guarded by the /api/admin rule in utils/supabase/session.ts).
// Moves a submission to one of the 9 official themes. Sends no email and
// leaves the review status alone. For full papers the registration's theme
// (shown on /ticket-status) is updated too.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    try {
        const { id } = await params;
        const { theme } = await req.json().catch(() => ({}));

        if (!isConferenceTheme(theme)) {
            return NextResponse.json({ error: 'Please select one of the 9 conference themes.' }, { status: 400 });
        }

        const supabase = getSupabaseAdmin();
        const { data, error } = await supabase
            .from('abstracts')
            .update({ topic: theme, updated_at: new Date().toISOString() })
            .eq('id', id)
            .select('id, topic, abstract_text')
            .single();

        if (error || !data) {
            return NextResponse.json({ error: 'Submission not found.' }, { status: 404 });
        }

        const ticketId = data.abstract_text?.match(/Ref ID:\s*(ORP5-FP-[A-Z0-9-]+)/i)?.[1];
        let registrationUpdated = false;
        if (ticketId) {
            const { data: regRows } = await supabase
                .from('registrations')
                .select('id, data')
                .filter('data->>ticket_number', 'eq', ticketId)
                .limit(1);
            const reg = regRows?.[0];
            if (reg) {
                const { error: regError } = await supabase
                    .from('registrations')
                    .update({ data: { ...(reg.data as any), theme } } as any)
                    .eq('id', reg.id);
                if (regError) throw new Error(`Registration update failed: ${regError.message}`);
                registrationUpdated = true;
            }
        }

        revalidatePath('/admin/submissions');
        revalidatePath('/moderator/dashboard');
        revalidatePath('/dashboard');

        return NextResponse.json({ success: true, id: data.id, theme: data.topic, ticketId: ticketId || null, registrationUpdated });
    } catch (error: any) {
        console.error('Theme update error:', error);
        return NextResponse.json({ error: error.message || 'Failed to update theme.' }, { status: 500 });
    }
}
