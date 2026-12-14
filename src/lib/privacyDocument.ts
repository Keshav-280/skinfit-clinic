import { CLINIC_PUBLIC_CONTACT } from "@/src/lib/clinicPublicContact";

/**
 * The "Your data and privacy" document patients download from their profile. The text lives here,
 * not on a screen, so the profile stays clean. Keep it in step with app/privacy/page.tsx.
 */
export type PrivacyDocSection = { heading: string; items: string[] };

export const PRIVACY_DOC_TITLE = "Your data and privacy at SkinFit";

export const PRIVACY_DOC_SECTIONS: PrivacyDocSection[] = [
  {
    heading: "What we collect",
    items: [
      "Account: your name, email, phone number, password (kept scrambled, never readable), profile photo and how you sign in.",
      "Skin and health answers: your questionnaire, skin type and sensitivity, concerns, treatment history, sleep, hydration, diet, sun exposure, weekly check-ins and, if you switch it on, cycle tracking.",
      "Face photos: the photos from each scan, and a reference photo with the numbers we use to check it is the same person.",
      "Scan results: scores, the marks our team draws on your photos, notes and your reports.",
      "Conversations: your messages to kAI, Clinic Support and your doctor, including voice notes and images you send.",
      "Clinic records: appointments, visit notes, treatments, reports from clinic machines, rewards and wallet activity.",
      "Technical: login times, device type, and your push-notification token.",
    ],
  },
  {
    heading: "Who can see it",
    items: [
      "You, in your own account.",
      "Your doctor and the SkinFit clinic team who look after you. Team members review your scan photos and scores before you see them.",
    ],
  },
  {
    heading: "Services that help us run SkinFit",
    items: [
      "Our servers (Amazon Web Services) store and process your data.",
      "A hosted skin-detection service (Roboflow) receives the scan photo to find spots and marks.",
      "An AI provider (OpenAI) receives your scores, check-in answers and messages to write reports and kAI replies. Your photos are not sent to it, and only your first name is used.",
      "Email, text-message and push-notification services (such as Expo and our email provider) deliver your codes, reminders and alerts.",
      "Google or Apple, only if you choose to sign in with them.",
      "We do not sell your information and we do not show you adverts.",
    ],
  },
  {
    heading: "Your photos and our model",
    items: [
      "We keep your scan photos, and the marks and scores our team adds to them, to train and improve SkinFit's skin-analysis model.",
      "If you do not want your photos used or kept, tell us in person at the clinic or write to us. We will remove them.",
    ],
  },
  {
    heading: "How long we keep it",
    items: [
      "While your account is active, and as needed for your care, security and the law.",
      "You can delete your account any time from your profile. Records a clinic must keep by law, such as billing for visits you attended, may stay with the clinic.",
      "Deleting your account does not erase the photos you uploaded. If you want them removed, ask us before you delete your account, because afterwards we can no longer tell which photos were yours.",
      "Copies kept for backups are removed within 14 days.",
    ],
  },
  {
    heading: "Your choices",
    items: [
      "Ask to see, correct or remove your information.",
      "Switch off email and push reminders in your profile.",
      "Ask us to remove your photos from model training.",
      "Delete your account from your profile.",
    ],
  },
  {
    heading: "Contact",
    items: [
      `${CLINIC_PUBLIC_CONTACT.legalName}, ${CLINIC_PUBLIC_CONTACT.addressLine}`,
      `Privacy questions: ${CLINIC_PUBLIC_CONTACT.email}`,
      "The full legal policy is at my.skinfitwellness.in/privacy.",
    ],
  },
];
