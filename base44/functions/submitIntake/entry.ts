import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { resolveFormLink, pickFields } from '../../shared/formLinkAccess.ts';

// Only the client's own answers may be written from the public form
const ANSWER_FIELDS = [
    'owner_name', 'owner_id_number', 'owner_phone', 'owner_email', 'address',
    'first_ever_pet', 'first_pet_story', 'not_first_pet_info',
    'pet_name', 'pet_type', 'pet_breed', 'pet_age', 'pet_gender', 'pet_neutered', 'pet_microchip',
    'pet_picture_url', 'vaccine_book_url', 'previous_treatments_file_url',
    'has_insurance', 'insurance_company', 'insurance_company_other', 'no_insurance_reason', 'considering_insurance_notes',
    'first_visit', 'how_heard_about_us', 'previous_clinic_name', 'previous_pet_name', 'prev_vet_likes', 'needs_from_us',
    'known_medical_issues', 'diet_food_type', 'behavioral_issues', 'vet_anxiety_level', 'anxiety_help_suggestions',
    'visit_reason_main', 'visit_reason_details', 'other_topics'
];

export default async function (req) {
    try {
        const base44 = createClientFromRequest(req);
        const body = await req.json().catch(() => ({}));

        // The link token is the access check: it identifies exactly one intake form and its clinic
        const { link, error, status } = await resolveFormLink(base44, body.token, 'intake');
        if (error) return Response.json({ success: false, error }, { status });

        const formId = link.form_id;
        const existingForm = await base44.asServiceRole.entities.IntakeForm.get(formId)
            .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
        if (!existingForm) return Response.json({ success: false, error: 'הטופס לא נמצא במערכת' }, { status: 404 });

        const clinic_id = existingForm.clinic_id;
        const formData = pickFields(body, ANSWER_FIELDS);

        // File/link fields must be http(s) URLs; anything else is dropped
        for (const key of ['pet_picture_url', 'vaccine_book_url', 'previous_treatments_file_url']) {
            if (formData[key] === undefined || formData[key] === null || formData[key] === '') continue;
            let ok = false;
            try { ok = ['https:', 'http:'].includes(new URL(String(formData[key])).protocol); } catch { ok = false; }
            if (!ok) delete formData[key];
        }

        const updatedForm = await base44.asServiceRole.entities.IntakeForm.update(formId, {
            ...formData,
            status: 'submitted',
            completed_at: new Date().toISOString(),
            client_consent: true
        });

        // Create / update the Client record in the form's clinic
        let clientId = null;
        if (formData.owner_name && (formData.owner_email || formData.owner_phone)) {
            try {
                const searchFilters = [];
                if (formData.owner_email) searchFilters.push({ email: formData.owner_email });
                if (formData.owner_phone) searchFilters.push({ phone: formData.owner_phone });

                const existingClients = await base44.asServiceRole.entities.Client.filter({ clinic_id, $or: searchFilters });
                if (existingClients.length > 0) {
                    const client = existingClients[0];
                    clientId = client.id;
                    await base44.asServiceRole.entities.Client.update(clientId, {
                        owner_name: formData.owner_name || client.owner_name,
                        phone: formData.owner_phone || client.phone,
                        email: formData.owner_email || client.email,
                        address: formData.address || client.address,
                        status: 'active'
                    });
                } else {
                    const client = await base44.asServiceRole.entities.Client.create({
                        clinic_id,
                        owner_name: formData.owner_name,
                        phone: formData.owner_phone || '',
                        email: formData.owner_email || '',
                        address: formData.address || '',
                        status: 'new'
                    });
                    clientId = client.id;
                }
            } catch (clientError) {
                console.warn('[submitIntake] Error handling client:', clientError);
            }
        }

        // Create / update the Pet record
        let petId = null;
        if (clientId && formData.pet_name) {
            try {
                const existingPets = await base44.asServiceRole.entities.Pet.filter({ clinic_id, client_id: clientId, pet_name: formData.pet_name });
                if (existingPets.length > 0) {
                    const pet = existingPets[0];
                    petId = pet.id;
                    await base44.asServiceRole.entities.Pet.update(petId, {
                        pet_type: formData.pet_type || pet.pet_type || 'כלב',
                        breed: formData.pet_breed || pet.breed,
                        age_estimate: formData.pet_age || pet.age_estimate,
                        gender: formData.pet_gender || pet.gender,
                        neutered: formData.pet_neutered || pet.neutered,
                        microchip: formData.pet_microchip || pet.microchip,
                        picture_url: formData.pet_picture_url || pet.picture_url,
                        status: 'active'
                    });
                } else {
                    const pet = await base44.asServiceRole.entities.Pet.create({
                        clinic_id,
                        client_id: clientId,
                        pet_name: formData.pet_name,
                        pet_type: formData.pet_type || 'כלב',
                        breed: formData.pet_breed || '',
                        age_estimate: formData.pet_age || '',
                        gender: formData.pet_gender || '',
                        neutered: formData.pet_neutered || '',
                        microchip: formData.pet_microchip || '',
                        color_markings: '',
                        picture_url: formData.pet_picture_url || '',
                        medical_conditions: [],
                        medications: [],
                        allergies: [],
                        status: 'active'
                    });
                    petId = pet.id;
                }
            } catch (petError) {
                console.warn('[submitIntake] Error handling pet:', petError);
            }
        }

        if (clientId || petId) {
            try {
                const finalUpdate = {};
                if (clientId) finalUpdate.client_id = clientId;
                if (petId) finalUpdate.pet_id = petId;
                await base44.asServiceRole.entities.IntakeForm.update(formId, finalUpdate);
            } catch (updateError) {
                console.warn('[submitIntake] Error updating IntakeForm with IDs:', updateError);
            }
        }

        return Response.json({
            success: true,
            message: 'טופס ההיכרות נשלח בהצלחה',
            intakeFormId: updatedForm.id,
            clientId,
            petId
        });
    } catch (error) {
        console.error('[submitIntake] Error:', error);
        if (error.status === 429) {
            return Response.json({ success: false, error: error.message }, { status: 429, headers: { 'Retry-After': '60' } });
        }
        return Response.json({ success: false, error: 'שגיאה בשליחת הטופס' }, { status: 500 });
    }
}