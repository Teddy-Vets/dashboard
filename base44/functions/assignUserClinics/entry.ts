import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// Admin-only: assigns a user's role and clinic membership (locked User fields)
export default async function (req) {
    try {
        const base44 = createClientFromRequest(req);
        const caller = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
        if (!caller) return Response.json({ error: 'Unauthorized' }, { status: 401 });
        if (caller.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

        const { user_id, email, role, clinic_ids } = await req.json().catch(() => ({}));
        if (!user_id && !email) return Response.json({ error: 'user_id or email is required' }, { status: 400 });
        if (!Array.isArray(clinic_ids) || clinic_ids.some((id) => typeof id !== 'string')) {
            return Response.json({ error: 'clinic_ids must be a list of clinic ids' }, { status: 400 });
        }
        if (role !== undefined && role !== 'admin' && role !== 'user') {
            return Response.json({ error: 'Invalid role' }, { status: 400 });
        }

        // Only real clinics can be assigned
        const uniqueIds = [...new Set(clinic_ids)];
        if (uniqueIds.length > 0) {
            const clinics = await base44.asServiceRole.entities.Clinic.filter({ id: { $in: uniqueIds } });
            if (clinics.length !== uniqueIds.length) {
                return Response.json({ error: 'Unknown clinic id' }, { status: 400 });
            }
        }

        let target = null;
        if (user_id) {
            target = await base44.asServiceRole.entities.User.get(user_id).catch((e) => (e.status === 404 ? null : Promise.reject(e)));
        } else {
            target = (await base44.asServiceRole.entities.User.filter({ email }))[0] || null;
        }
        if (!target) return Response.json({ error: 'User not found' }, { status: 404 });

        const update = { clinic_ids: uniqueIds, clinic_id: uniqueIds[0] || null };
        if (role !== undefined) update.role = role;
        await base44.asServiceRole.entities.User.update(target.id, update);

        return Response.json({ success: true, user_id: target.id });
    } catch (error) {
        if (error.status === 429) {
            return Response.json({ error: error.message }, { status: 429, headers: { 'Retry-After': '60' } });
        }
        return Response.json({ error: error.message }, { status: 500 });
    }
}