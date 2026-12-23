import { randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getPayload } from 'payload';
import config from '@payload-config';
import { canManageEditorialTeam, canAssignStaffRole, hasRole, staffRoles, type StaffRole } from '@/cms/access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const headers = { 'Cache-Control': 'no-store, private', 'Referrer-Policy': 'no-referrer' };
function reply(message: string, status: number) {
  return NextResponse.json({ message }, { status, headers });
}

// Invite delivery is restricted to newsroom managers. The initial random
// password is never disclosed; staff choose their own through a one-time link.
export async function POST(request: NextRequest) {
  const configured = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000';
  const origin = new URL(configured === 'https://ogastv-cms.inspirarestudio.com'
    ? 'https://ogastvafrica.ng' : configured).origin;
  if (request.headers.get('origin') !== origin) return reply('Request blocked.', 403);
  if (!request.headers.get('content-type')?.startsWith('application/json')
    || Number(request.headers.get('content-length') || 0) > 4096) return reply('Invalid request.', 400);

  const payload = await getPayload({ config });
  const { user } = await payload.auth({ headers: request.headers });
  if (!canManageEditorialTeam(user)) return reply('Newsroom management access required.', 403);

  const input = await request.json().catch(() => null) as
    { email?: unknown; name?: unknown; role?: unknown; recovery?: unknown } | null;
  const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
  const name = typeof input?.name === 'string' ? input.name.trim() : '';
  const role = input?.role as StaffRole;
  const recovery = input?.recovery === true;
  if (recovery && !hasRole(user, 'administrator')) return reply('Only administrators can issue account recovery links.', 403);
  if (name.length < 2 || name.length > 100 || email.length > 200
    || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || !staffRoles.includes(role)) return reply('Enter a valid name, email and role.', 400);

  if (!canAssignStaffRole(user, role)) return reply('You cannot assign this staff role.', 403);
  const temporaryPassword = randomBytes(36).toString('base64url');
  let newId: string | number | undefined;
  let createdHere = false;
  try {
    const created = recovery
      ? (await payload.find({ collection: 'staff-users', where: { email: { equals: email } },
          limit: 1, overrideAccess: true })).docs[0]
      : await payload.create({
          collection: 'staff-users', user, overrideAccess: false,
          disableVerificationEmail: true,
          data: { email, name, role, password: temporaryPassword },
        });
    if (!created || (recovery && (created.role === 'administrator' || created.role !== role))) {
      return reply('Account recovery is unavailable for this member.', 403);
    }
    createdHere = !recovery;
    newId = created.id;
    const full = await payload.findByID({
      collection: 'staff-users', id: newId,
      overrideAccess: true, showHiddenFields: true,
    }) as typeof created & { _verificationToken?: string; _verified?: boolean };
    if (!full._verified) {
      if (!full._verificationToken) throw new Error('Verification token unavailable');
      await payload.verifyEmail({ collection: 'staff-users', token: full._verificationToken });
    }
    const token = await payload.forgotPassword({
      collection: 'staff-users', data: { email }, disableEmail: true,
    });
    if (typeof token !== 'string' || !token) throw new Error('Setup token unavailable');
    const setupUrl = new URL('/studio/reset-password', origin);
    setupUrl.searchParams.set('token', token);
    if (!recovery) setupUrl.searchParams.set('invite', '1');
    const activationUrl = setupUrl.toString();
    if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && process.env.SMTP_FROM_ADDRESS) {
      try {
        await payload.sendEmail({
          to: email,
          subject: recovery ? 'OgasTV Studio password recovery' : 'You have been invited to OgasTV Studio',
          text: 'Your newsroom account is ready. Choose your password using this private setup link: ' + activationUrl,
          html: '<p>Your OgasTV Studio account is ready.</p><p><a href="' + activationUrl.replace(/&/g, '&amp;') + '">Set up your account</a></p><p>This private link expires in one hour. Do not forward it.</p>',
        });
        return NextResponse.json({ id: newId, email, name, role, delivery: 'email',
          message: 'Invitation accepted by the email server. The new member can choose their password from the email.' }, { status: 201, headers });
      } catch {
        console.error('[OgasTV] Invitation email delivery failed; private link available');
      }
    }
    return NextResponse.json({
      id: newId, email, name, role, delivery: 'link', activationUrl,
      message: 'Invitation created. Share the private setup link with the new member within one hour.',
    }, { status: 201, headers });
  } catch (error) {
    // Avoid leaving an inaccessible half-created staff account behind.
    if (createdHere && newId !== undefined) {
      try { await payload.delete({ collection: 'staff-users', id: newId, overrideAccess: true }); }
      catch { console.error('[OgasTV] Staff provisioning rollback failed'); }
    }
    console.error('[OgasTV] Staff provisioning failed', error instanceof Error ? error.name : 'unknown');
    return reply('Account could not be created. Confirm the email is not already registered.', 422);
  }
}
