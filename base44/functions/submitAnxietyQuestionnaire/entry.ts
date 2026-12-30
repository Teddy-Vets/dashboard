import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { resolveFormLink, pickFields } from '../../shared/formLinkAccess.ts';

const ANSWER_FIELDS = [
    'q1_home_reaction', 'qa1_coping_methods', 'qa1_other_method', 'q2_travel_behavior',
    'q3_clinic_entrance', 'qa3_clinic_help', 'qa3_other_help', 'q4_examination_reaction',
    'q5_owner_hesitation', 'qa5_owner_comfort', 'qa5_other_comfort', 'q6_improvement_suggestions',
    'q7_difficult_treatments', 'q7_difficult_treatments_details', 'q8_owner_feelings',
    'qa8_owner_relaxation', 'qa8_other_relaxation', 'q9_victory_visits', 'anxiety_score'
];

export default async function (req) {
    try {
        const base44 = createClientFromRequest(req);
        const formData = await req.json().catch(() => ({}));

        // The link token is the access check: it identifies exactly one questionnaire
        const { link, error, status } = await resolveFormLink(base44, formData.token, 'anxiety_questionnaire');
        if (error) return Response.json({ success: false, error }, { status });

        const updatedQuestionnaire = await base44.asServiceRole.entities.AnxietyQuestionnaire.update(link.form_id, {
            ...pickFields(formData, ANSWER_FIELDS),
            status: 'completed',
            completed_at: new Date().toISOString()
        });

        return Response.json({
            success: true,
            message: 'שאלון החרדה נשלח בהצלחה',
            questionnaireId: updatedQuestionnaire.id
        });
    } catch (error) {
        console.error('[submitAnxietyQuestionnaire] Error:', error);
        if (error.status === 429) {
            return Response.json({ success: false, error: error.message }, { status: 429, headers: { 'Retry-After': '60' } });
        }
        return Response.json({ success: false, error: 'שגיאה בשליחת השאלון' }, { status: 500 });
    }
}