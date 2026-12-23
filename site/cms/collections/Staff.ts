import type { CollectionConfig, Where } from 'payload';
import { getStaff, hasRole, isStaff, staffRoles, canManageEditorialTeam, canAssignStaffRole } from '../access';
import { FIRST_ADMIN_EMAIL } from '../first-admin-invite';

export const Staff: CollectionConfig = {
  slug: 'staff-users',
  auth: {
    // Always use secure HTTPS cookies for the public newsroom; allow plain
    // HTTP only for explicitly configured localhost development/CI.
    cookies: {
      secure: (process.env.NEXT_PUBLIC_SERVER_URL || 'https://ogastvafrica.ng').startsWith('https://'),
      sameSite: 'Lax',
    },
    verify: {
      generateEmailSubject: () => 'Verify your OgasTV Studio account',
      generateEmailHTML: ({ token }) => {
        const url = ((process.env.NEXT_PUBLIC_SERVER_URL === 'https://ogastv-cms.inspirarestudio.com') ? 'https://ogastvafrica.ng' : (process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000')).replace(/\/$/, '')
          + '/studio/verify?token=' + encodeURIComponent(token);
        return '<p>Welcome to the OgasTV Nigeria newsroom.</p><p>Verify your account to get started:</p><p><a href="' + url + '">Verify your OgasTV Studio account</a></p>';
      },
    },
    forgotPassword: {
      minRequestInterval: 60_000,
      expiration: 60 * 60 * 1000,
      generateEmailSubject: () => 'Reset your OgasTV Studio password',
      generateEmailHTML: ({ token } = {}) => {
        if (!token) throw new Error('Missing password-reset token');
        const url = ((process.env.NEXT_PUBLIC_SERVER_URL === 'https://ogastv-cms.inspirarestudio.com') ? 'https://ogastvafrica.ng' : (process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000')).replace(/\/$/, '')
          + '/studio/reset-password?token=' + encodeURIComponent(token);
        return '<p>A password reset was requested for your OgasTV Studio account.</p><p><a href="' + url + '">Reset your password</a></p><p>If you did not request this, you can ignore this email.</p>';
      },
    },
    maxLoginAttempts: 5,
    lockTime: 15 * 60 * 1000,
    tokenExpiration: 60 * 60 * 8,
  },
  admin: { useAsTitle: 'name', group: 'Team', defaultColumns: ['name', 'email', 'role'] },
  access: {
    admin: ({ req }) => isStaff(req.user),
    read: ({ req }) =>
      hasRole(req.user, 'administrator') ? true :
      hasRole(req.user, 'editor_in_chief') ? ({ or: [{ id: { equals: getStaff(req.user)!.id } }, { role: { in: ['editor', 'journalist'] } }] } as Where) :
      getStaff(req.user) ? { id: { equals: getStaff(req.user)!.id } } : false,
    // Staff registration is NEVER public. The one-time invitation is a server-side
    // Local API operation; it does not open this REST access check.
    create: ({ req }) => canManageEditorialTeam(req.user),
    update: ({ req }) => {
      if (hasRole(req.user, 'administrator')) return true;
      const actor = getStaff(req.user);
      return actor ? { id: { equals: actor.id } } : false;
    },
    delete: ({ req }) => hasRole(req.user, 'administrator'),
  },
  fields: [
    { name: 'name', type: 'text', required: true },
    {
      name: 'role', type: 'select', required: true, defaultValue: 'journalist',
      options: staffRoles.map((role) => ({ label: role.replace(/_/g, ' '), value: role })),
      access: {
        create: ({ req }) => canManageEditorialTeam(req.user),
        update: ({ req }) => hasRole(req.user, 'administrator'),
      },
    },
    { name: 'bio', type: 'textarea' },
    { name: 'portrait', type: 'upload', relationTo: 'media' },
  ],
  hooks: {
    beforeOperation: [
      ({ args, operation }) => {
        // Do not let the public recovery endpoint invalidate private invitations
        // or send sensitive tokens to Payload's fallback logger without SMTP.
        if (operation === 'forgotPassword'
          && !(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && process.env.SMTP_FROM_ADDRESS)
          && !('disableEmail' in args && args.disableEmail === true)) {
          throw new Error('Email recovery is unavailable.');
        }
        return args;
      },
    ],
    beforeChange: [
      async ({ req, data, operation }) => {
        if (operation === 'create' && getStaff(req.user) && !canAssignStaffRole(req.user, data.role || 'journalist')) {
          throw new Error('You cannot assign this staff role.');
        }
        if (operation === 'create' && !getStaff(req.user)) {
          // The server-only invitation endpoint supplies this context AFTER checking
          // its expiring token, the destination email and that no staff account exists.
          const verifiedInvite = req.context?.verifiedFirstAdminInvite === true;
          const count = await req.payload.count({ collection: 'staff-users', overrideAccess: true });
          if (!verifiedInvite || String(data.email).toLowerCase() !== FIRST_ADMIN_EMAIL || count.totalDocs !== 0)
            throw new Error('Staff accounts must be created by an administrator.');
          return { ...data, role: 'administrator' };
        }
        return data;
      },
    ],
  },
};
