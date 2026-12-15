import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { sendFullPaperConfirmationEmail, sendFullPaperAcceptedEmail } from '@/lib/email';
import { isConferenceTheme } from '@/lib/conferenceThemes';

export const dynamic = 'force-dynamic';

// Admin-only (guarded by the /api/admin rule in utils/supabase/session.ts).
// Adds a Bio Web of Conferences full paper by hand, mirroring /api/full-paper:
// one row in 'registrations' (fee + ticket) and one in 'abstracts' (review list).
export async function POST(request: Request) {
    try {
        const supabase = getSupabaseAdmin();
        const body = await request.json();

        const str = (v: unknown) => (v == null ? '' : String(v).trim());
        const paperTitle = str(body.paperTitle);
        const fullName = str(body.fullName);
        const email = str(body.email).toLowerCase();
        const articleType = str(body.articleType) || 'Original Research Paper';
        const theme = str(body.theme);
        const isIndian = body.nationality !== 'foreign';
        const status = ['pending', 'accepted', 'revision', 'rejected'].includes(body.status) ? body.status : 'pending';

        if (!paperTitle || !fullName || !theme) {
            return NextResponse.json({ error: 'Paper title, author name and theme are required.' }, { status: 400 });
        }
        if (!isConferenceTheme(theme)) {
            return NextResponse.json({ error: 'Please select one of the 9 conference themes.' }, { status: 400 });
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return NextResponse.json({ error: 'A valid author email is required.' }, { status: 400 });
        }

        // Indian authors ₹6,000; foreign authors US$ 50.
        const feeAmount = isIndian ? 6000 : 50;
        const currency = isIndian ? 'INR' : 'USD';

        let ticketId = '';
        for (let attempt = 0; attempt < 10 && !ticketId; attempt++) {
            const candidate = `ORP5-FP-${isIndian ? 'IND' : 'INT'}-${Math.floor(10000 + Math.random() * 90000)}`;
            const { count, error: lookupError } = await supabase
                .from('registrations')
                .select('id', { count: 'exact', head: true })
                .filter('data->>ticket_number', 'eq', candidate);
            if (lookupError) throw new Error(`Ticket lookup failed: ${lookupError.message}`);
            if (!count) ticketId = candidate;
        }
        if (!ticketId) throw new Error('Could not generate a unique ticket number.');

        const manuscriptUrl = str(body.manuscriptUrl) || null;
        const plagiarismReportUrl = str(body.plagiarismReportUrl) || null;
        const abstract = str(body.abstract);

        const { error: regError } = await supabase.from('registrations').insert({
            status: 'pending',
            data: {
                ticket_number: ticketId,
                full_name: fullName,
                email,
                phone: str(body.phone),
                institution: str(body.institution),
                designation: '',
                department: '',
                country: str(body.country) || (isIndian ? 'India' : ''),
                nationality: isIndian ? 'indian' : 'foreign',
                category: `Full Paper (${articleType})`,
                mode: 'Bio Web Publication',
                membership_type: 'Bio Web Author',
                fee_amount: feeAmount,
                currency,
                payment_status: 'pending_acceptance',
                review_status: status === 'pending' ? 'under_review' : status,
                payment_mode: 'Bank Transfer (Upon Acceptance)',
                payment_date: null,
                utr_number: null,
                proof_url: null,
                payment_proof_url: null,
                type: 'full_length_paper',
                paper_title: paperTitle,
                article_type: articleType,
                theme,
                co_authors: str(body.coAuthors),
                abstract_text: abstract,
                keywords: '',
                manuscript_url: manuscriptUrl,
                plagiarism_report_url: plagiarismReportUrl,
                supplementary_url: null,
                tags: ['FULL_PAPER', 'BIO_WEB', isIndian ? 'INDIAN' : 'FOREIGN',
                    articleType === 'Review Article' ? 'REVIEW_ARTICLE' : 'RESEARCH_PAPER', 'ADMIN_MANUAL'],
                added_manually_by_admin: true,
                submittedAt: new Date().toISOString(),
            },
        } as any);
        if (regError) throw new Error(`Database error: ${regError.message}`);

        const { data: abstractRow, error: absError } = await supabase
            .from('abstracts')
            .insert({
                title: `[FULL PAPER] ${paperTitle}`,
                abstract_text: (abstract ? `${abstract}\n\n` : '') +
                    `Bio Web of Conferences (EDP Sciences) Full Length Paper Submission.\nType: ${articleType}\nTrack: ${theme}\nRef ID: ${ticketId}\nStatus: Added manually by admin` +
                    (plagiarismReportUrl ? `\nPlagiarism Report: ${plagiarismReportUrl}` : ''),
                category: articleType,
                topic: theme,
                file_url: manuscriptUrl,
                status,
                author_name: fullName,
                email,
                phone: str(body.phone),
                institution: str(body.institution),
            } as any)
            .select()
            .single();
        if (absError) throw new Error(`Database error (abstracts): ${absError.message}`);

        if (body.sendEmail) {
            try {
                if (status === 'accepted') {
                    await sendFullPaperAcceptedEmail({ to: email, authorName: fullName, paperTitle, ticketId, amount: feeAmount, currency });
                } else {
                    await sendFullPaperConfirmationEmail({ to: email, authorName: fullName, paperTitle, ticketId, articleType, theme, amount: feeAmount, currency });
                }
            } catch (emailErr) {
                console.error('Failed to send email for manual full paper:', emailErr);
            }
        }

        return NextResponse.json({ success: true, ticketId, data: abstractRow });
    } catch (error: any) {
        console.error('Admin manual full paper error:', error);
        return NextResponse.json({ error: error.message || 'Failed to add full paper.' }, { status: 500 });
    }
}
