import type { ManualRole, ManualRoleGuide, ManualSection } from './manualPorRol';

export const FLUJO_LISTADO_DETALLE_EN: ManualSection = {
  id: 'flujo-listado-detalle',
  title: 'Workflow: Fleet list → device telemetry',
  summary:
    'To view a container, start in the Fleet list and open its details. There you can see live status, the official history, reefer alarms, and, if you have permission, temperature control or telemetry analysis.',
  steps: [
    'Open Fleet list from the menu. It shows the fleet assigned to you, not other customers’ fleets.',
    'Use search or the filters (ONLINE / WAIT / OFFLINE, In range / Out of range) to find the device.',
    'Click the device row. The /listado/detalle page opens with the IMEI and telemetry source (TUNEL, STARCOOL, etc.).',
    'In the details, check the temperatures, set point, connection status, and active alarms.',
    'Scroll to the official history, choose the dates, and click Search. If your access to the device starts on a specific date, you will not see earlier data.',
    'If the superadmin enabled Telemetry analysis for your account, the panel appears below the history. If Temperature control is enabled for TUNEL devices, you will see the command panel.',
  ],
  example:
    'Example: On Home, click the Out of range card → open the filtered Fleet list → open ZGRU9014275 → check the last few hours of history → export a CSV for the customer.',
  tips: [
    'On Home, you can also open device details from “Latest devices with alarms” or “Longest offline.”',
    'If no devices are assigned, you will see a notice. Help and Profile are still available, but Fleet list and Home will not show fleet data.',
  ],
};

export const MANUAL_POR_ROL_EN: Record<ManualRole, ManualRoleGuide> = {
  monitoreo: {
    role: 'monitoreo',
    label: 'Monitoring user',
    intro:
      'Use this account to monitor and operate your assigned fleet. You can view temperatures, history, device alarms, and email incidents, but cannot manage users or configure alert groups.',
    sections: [
      {
        id: 'inicio',
        title: 'Home',
        summary:
          'See how many devices are ONLINE, WAIT, or OFFLINE and how many are In range or Out of range, along with highlights for alarms, emails, and offline devices.',
        steps: [
          'When you sign in, the ZTRACK logo appears while data loads (“Linking new data…” / “Integrating data and analyzing…”).',
          'Click a KPI card, such as OFFLINE, to open the Fleet list with that filter applied.',
          'Review “Latest devices with alarms” and open the device details if you need to investigate.',
        ],
        example:
          'If “Longest offline” shows an IMEI, open it and confirm the last transmission in the device details.',
        tips: [
          'You can only see data from the date each device was assigned to you.',
        ],
      },
      FLUJO_LISTADO_DETALLE_EN,
      {
        id: 'alarmas',
        title: 'Alarms',
        summary:
          'Alarm events reported in telemetry by the device controller are linked to the MP4000 catalog.',
        steps: [
          'Open Alarms to see active or recent events for your devices.',
          'Mark the alarm as resolved once you have checked it on site or with the customer.',
          'The catalog provides plain-language messages. Only admins and superadmins can see the full technical details.',
        ],
        example:
          'A return air sensor alarm appears → open the device in Fleet list → confirm the abnormal return air reading on the chart.',
      },
      {
        id: 'incidentes',
        title: 'Email incidents',
        summary:
          'Review incidents the email system has already reported, such as out-of-range or offline events, for devices in groups you belong to.',
        steps: [
          'Filter by Pending or Resolved.',
          'Read the subject, threshold, and timing. Leave a comment if applicable.',
          'Mark the incident as resolved once it has been handled.',
        ],
        tips: [
          'If you have no devices in active email groups, this inbox may be empty even if you have devices in the Fleet list.',
        ],
      },
      {
        id: 'perfil-ayuda',
        title: 'Profile and Help',
        summary: 'Personal settings and support contacts are always available, even if you have no assigned fleet.',
        steps: [
          'In Profile, change your password, time zone, temperature unit (°C/°F), or language.',
          'In Help / Support, contact support by phone, email, or WhatsApp, and read this guide.',
        ],
      },
    ],
  },

  admin: {
    role: 'admin',
    label: 'Administrator',
    intro:
      'In addition to monitoring your fleet, you manage the users you create, assign devices from the fleet the superadmin has authorized, and configure email and alerts. You cannot create fleet IMEI groups or grant permissions the superadmin has not given you.',
    sections: [
      {
        id: 'inicio-listado',
        title: 'Home and Fleet list',
        summary: 'The same views as for monitoring users, covering your entire authorized fleet: groups and directly assigned IMEIs.',
        steps: [
          'Use Home as the customer’s operations dashboard.',
          'Open device details from Fleet list for telemetry, history, and any additional panels you can access.',
        ],
        tips: [
          'Temperature control and Telemetry analysis appear only if the superadmin enabled them for you. You can then enable them for your users.',
        ],
      },
      FLUJO_LISTADO_DETALLE_EN,
      {
        id: 'usuarios',
        title: 'Users',
        summary: 'Create monitoring accounts within your quota (three by default).',
        steps: [
          'Create the user with personal details and a password.',
          'Enable Temperature control or Telemetry analysis only if you have those permissions yourself.',
          'Do not enter an IMEI here. Assign the fleet in Administration.',
        ],
        example:
          'Create “monitoreo.ransa” → go to Administration → select the “Monitoreo RANSA” group → set Data access from to 18 August 2026 → save.',
      },
      {
        id: 'administracion',
        title: 'Administration (assignments)',
        summary:
          'Assign groups or IMEIs to your users and set the earliest date from which they can see historical data.',
        steps: [
          'Select the user from the list.',
          'Select groups, individual devices, or both from your fleet.',
          'Set “Data access from” (today by default). You can choose an earlier date if the device was already with the customer.',
          'Save. You can leave the user with no devices, in which case they will see an empty-fleet notice.',
        ],
        tips: [
          'If you reassign the same IMEI, the new date becomes the cutoff for that account’s history.',
          'Only the superadmin can create or edit groups and their IMEI membership.',
        ],
      },
      {
        id: 'correo',
        title: 'Email & alerts',
        summary:
          'Up to 2 groups and 3 email addresses per group. Emails are sent automatically about every 2 minutes.',
        steps: [
          'Create a group and add recipients and devices from your fleet.',
          'Set the group thresholds for hours out of range.',
          'Under Device alerts, customize temperature margins or set 30-minute or 1-hour alerts if needed.',
          'Review Send log and Email incidents.',
        ],
        example:
          'The “Monitoreo RANSA” group has 2 email addresses → a device is out of range for 2 h → an email is sent automatically → a pending incident appears.',
        tips: [
          'When an IMEI is reassigned, custom alert settings from the previous customer do not carry over.',
        ],
      },
      {
        id: 'alarmas-catalogo',
        title: 'Alarms and Alarm catalog',
        summary: 'Manage operational alarms and look up or edit the MP4000 catalog.',
        steps: [
          'Alarms: manage events for your devices.',
          'Alarm catalog: look up codes and messages. You can edit entries if you have catalog management access.',
        ],
      },
    ],
  },

  superadmin: {
    role: 'superadmin',
    label: 'Superadministrator',
    intro:
      'You have full access to the global fleet, companies, groups, IMEIs, email without quotas, audits, signal analysis, and Help / Support editing. You decide who sees which data and from what date.',
    sections: [
      {
        id: 'gobernanza',
        title: 'Fleet and account management',
        summary: 'Companies → IMEI groups → assignments to admins or users → special permissions.',
        steps: [
          'Companies: manage customer records and legal company names.',
          'Administration → Groups: create groups and add IMEIs. Only the superadmin can do this.',
          'Administration → Assignments: assign a fleet to an admin or user and set the access start date.',
          'Users: create admins, set their maxManagedUsers quota, and enable Temperature control or Telemetry analysis as needed.',
        ],
        example:
          'New customer: create the RANSA company → create a group with 14 IMEIs → assign it to the RANSA admin with access from the day the devices entered the yard → the admin creates 2 monitoring accounts.',
      },
      FLUJO_LISTADO_DETALLE_EN,
      {
        id: 'correo-completo',
        title: 'Email (SMTP, cycles, and cleanup)',
        summary: 'Configure the sender, review evaluation cycles, and clean up histories.',
        steps: [
          'Sender tab: configure SMTP for outgoing mail.',
          'Groups are unlimited. Click Run now to trigger a cycle.',
          'Analysis cycles: diagnose why an alert was or was not sent.',
          'Device alerts: customize settings by owner.',
        ],
      },
      {
        id: 'auditoria-senal',
        title: 'Audit and Signal analysis',
        summary: 'Trace user actions and investigate WAIT and OFFLINE connectivity.',
        steps: [
          'Control / Audit: review remote commands (set point, defrost, stop).',
          'User audit: review sign-ins, device detail views, downloads, and CRUD actions.',
          'Signal analysis: review devices by recent disconnection, range history, telemetry, and events.',
        ],
      },
      {
        id: 'modulos-adicionales',
        title: 'Monitoring, Locations, and Alarm settings',
        summary:
          'These items in the full menu provide supporting views. For day-to-day operations, use Fleet list → device details and Email.',
        steps: [
          'Monitoring: supplemental history charts.',
          'Locations: device location and map, linked from the device details.',
          'Alarm settings: supplemental local rules. Live email alerts are configured in Email.',
        ],
      },
      {
        id: 'ayuda-edit',
        title: 'Edit Help / Support',
        summary: 'Edit contact details, FAQs, and links visible to all roles.',
        steps: [
          'Open Help / Support → Edit content → Save.',
          'This page’s role-based manual is maintained in code, with Ayuda_usuario.md as the reference.',
        ],
      },
    ],
  },
};
