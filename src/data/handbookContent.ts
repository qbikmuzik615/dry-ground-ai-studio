export interface WeeklyQuestion {
  id: string;
  number: number;
  prompt: string;
  type: 'yesno' | 'text' | 'textarea';
  placeholder?: string;
}

export const WEEKLY_CHECKIN_QUESTIONS: WeeklyQuestion[] = [
  { id: 'q1', number: 1, prompt: 'Are you actively participating in a 12-step program?', type: 'yesno' },
  { id: 'q2', number: 2, prompt: 'Did you attend 5 meetings this week? (3/week after 12 months sobriety)', type: 'yesno' },
  { id: 'q3', number: 3, prompt: 'Did you hand in your meeting sheet with chairperson signatures?', type: 'yesno' },
  { id: 'q4', number: 4, prompt: 'Are you actively working with a sponsor?', type: 'yesno' },
  { id: 'q5', number: 5, prompt: "What is your sponsor's name?", type: 'text', placeholder: 'First name or initials' },
  { id: 'q6', number: 6, prompt: 'When was the last time you met with your sponsor?', type: 'text', placeholder: 'e.g., Tuesday evening after Last Stop Club' },
  { id: 'q7', number: 7, prompt: 'What step are you currently working on?', type: 'text', placeholder: 'e.g., Step 4 inventory' },
  { id: 'q8', number: 8, prompt: 'If you are not on a disability check, are you currently employed?', type: 'yesno' },
  { id: 'q9', number: 9, prompt: 'Did you take a drug test this week?', type: 'yesno' },
  { id: 'q10', number: 10, prompt: 'Which question (#) above did you say "NO" to this week that you commit to saying "YES" to next week?', type: 'text', placeholder: 'e.g., #4 — asking for a sponsor after Thursday meeting' },
  { id: 'q11', number: 11, prompt: "What's one way your life is better today in sobriety than it was in active addiction?", type: 'textarea', placeholder: 'Write honestly for your own reflection...' },
  { id: 'q12', number: 12, prompt: 'What are you grateful for this week?', type: 'textarea', placeholder: 'Name 1–3 concrete things...' },
  { id: 'q13', number: 13, prompt: 'What did you struggle with or what caused stress this week?', type: 'textarea', placeholder: 'Work, family, triggers, rest...' },
  { id: 'q14', number: 14, prompt: "What's the next step of action you can take to help get rid of or reduce that stress moving forward?", type: 'textarea', placeholder: 'One practical action for the next 48 hours...' },
  { id: 'q15', number: 15, prompt: 'What is your sober date? Are you celebrating any milestones?', type: 'text', placeholder: 'Optional — e.g., 60 days next Friday' },
  { id: 'q16', number: 16, prompt: 'In what way were you thinking of someone besides yourself this week? How were you of service to others?', type: 'textarea', placeholder: 'Helped a housemate, drove someone to a meeting, listened...' },
];

export interface ReentryResourceItem {
  name: string;
  address?: string;
  phone?: string;
  hours?: string;
  url?: string;
  notes: string;
}

export interface ReentryChapter {
  stepNumber: number;
  slug: string;
  title: string;
  subtitle: string;
  summary: string;
  checklist: string[];
  searchQueryHint: string;
  mapsQueryHint: string;
  resources: ReentryResourceItem[];
}

export const REENTRY_GUIDE_CHAPTERS: ReentryChapter[] = [
  {
    stepNumber: 1,
    slug: 'vital-ids',
    title: 'Birth Certificate, Social Security Card, Voter Card & TN State ID',
    subtitle: 'Foundational documents required for work, benefits, and banking',
    summary:
      'Complete these in order when possible. You can use Nashville Public Library branches for free computer access and printing (Edmondson Pike, Southeast Antioch, and Thompson Lane branches).',
    checklist: [
      'Call Lentz Public Health Center (615-340-5611) to confirm accepted secondary documents before visiting.',
      'Order or pick up certified Birth Certificate ($15 in person).',
      'Request a free replacement Social Security Card online at ssa.gov/myaccount or at 120 Athens Way.',
      'Gather 2 proofs of Tennessee residency (Dry Ground signed residency agreement + residency verification letter counts as 1 proof; add voter card, employer letter, or W-2 for the 2nd).',
      'Visit a Tennessee Driver Services Center for your TN State Photo ID or REAL ID.',
    ],
    searchQueryHint: 'Current hours and requirements for Davidson County Vital Records Lentz Public Health Center and Nashville Social Security office',
    mapsQueryHint: 'Nashville Public Library branches and Tennessee Driver Services Center near 37211 Nashville',
    resources: [
      {
        name: 'Metro Public Health Dept — Lentz Public Health Center (Davidson County Vital Records)',
        address: '2500 Charlotte Ave, Nashville, TN 37209',
        phone: '615-340-5611',
        hours: 'Mon–Fri, 8:00 AM – 4:00 PM',
        notes: 'Same-day birth certificate printing ($15/copy). Ask clerk about No-ID alternative verification.',
      },
      {
        name: 'Tennessee Office of Vital Records (Andrew Johnson Tower)',
        address: '710 James Robertson Pkwy, 1st Floor (Rosa Parks Blvd entrance), Nashville, TN 37243',
        hours: 'Mon–Fri, 8:00 AM – 4:00 PM',
        url: 'https://www.vitalchek.com/v/vital-records/tennessee/tennessee-vital-records',
        notes: 'State vital records office ($15/copy). VitalChek available online if you cannot travel.',
      },
      {
        name: 'Nashville Social Security Office (SSA)',
        address: '120 Athens Way, Nashville, TN 37228',
        phone: '(877) 808-5461',
        hours: 'Mon–Fri, 9:00 AM – 4:00 PM (call ahead for appointments)',
        url: 'https://www.ssa.gov/myaccount',
        notes: 'Replacement Social Security cards are free. Mail delivery typically 7–14 business days.',
      },
      {
        name: 'Davidson County Election Commission (Voter Registration Card)',
        address: '1417 Murfreesboro Pike, 1st Floor, Nashville, TN 37217 (Mail: P.O. Box 650, Nashville, TN 37202)',
        notes: 'Voter registration card is a helpful secondary proof of Tennessee residency for State ID.',
      },
      {
        name: 'Nashville Public Library — Nearby Branches (Free Computers & Printing)',
        address: 'Edmondson Pike (5501 Edmondson Pike) · Southeast (5260 Hickory Hollow Pkwy #201) · Thompson Lane (380 Thompson Ln)',
        url: 'https://library.nashville.org/',
        notes: 'Use library computers to submit One DHS, SSA, and job applications and print forms.',
      },
    ],
  },
  {
    stepNumber: 2,
    slug: 'snap',
    title: 'Get SNAP / Food Stamps',
    subtitle: 'Reliable nutrition stabilizes recovery and reduces daily stress',
    summary:
      'Even if you are working or living in a sober living home, apply through the Tennessee Department of Human Services (TDHS) One DHS portal. Many residents qualify for expedited benefits within 7 days.',
    checklist: [
      'Create an account on the One DHS Customer Portal.',
      'Upload Photo ID, SSN, proof of address/rent, and pay stubs (if employed).',
      'Watch for a caseworker phone interview within 4–10 days.',
      'Receive your EBT card upon approval and save your verification letter for the free WeGo Bus Pass.',
    ],
    searchQueryHint: 'Tennessee One DHS SNAP food stamps eligibility and Davidson County TDHS office hours',
    mapsQueryHint: 'Tennessee Department of Human Services Davidson County office 1000 2nd Ave N Nashville',
    resources: [
      {
        name: 'TDHS One DHS Customer Portal',
        phone: '1-833-772-8347 (1-833-772-TDHS)',
        url: 'https://onedhs.tn.gov/',
        notes: 'Fastest application path from phone or library computer.',
      },
      {
        name: 'TDHS Davidson County Office (In-Person Help)',
        address: '1000 2nd Ave N, Nashville, TN 37243',
        phone: '615-532-4000',
        notes: 'Face-to-face assistance with SNAP applications and document uploads.',
      },
    ],
  },
  {
    stepNumber: 3,
    slug: 'wego-journey-pass',
    title: 'Get a FREE Bus Pass for 3 Years (WeGo Journey Pass)',
    subtitle: 'Income-based fare-free transit across all WeGo Local & Regional Buses',
    summary:
      'Davidson County residents receiving SNAP, Medicaid/TennCare, or services from MAC, Metro Public Health, or MDHA qualify for a free 3-year QuickTicket Journey Pass.',
    checklist: [
      'Bring Photo ID, proof of Davidson County residency, and SNAP/One DHS verification letter.',
      'Attend an official WeGo Journey Pass outreach signup event (WeGo Central or Nashville Public Libraries such as Southeast Library on Hickory Hollow Pkwy).',
      'Activate your QuickTicket card on site with name, DOB, and contact info.',
    ],
    searchQueryHint: 'WeGo Public Transit Journey Pass upcoming registration events Nashville TN',
    mapsQueryHint: 'Elizabeth Duff Transit Center WeGo Central Nashville TN',
    resources: [
      {
        name: 'WeGo Journey Pass Outreach Program',
        address: 'Elizabeth Duff Transit Center at WeGo Central, 400 Dr. M.L.K. Jr. Blvd, Nashville, TN 37219',
        url: 'https://www.wegotransit.com/journey-pass/',
        notes: 'Covers all WeGo Local and Regional buses (excludes regional vanpools and WeGo Star rail). Check website for monthly library signup dates.',
      },
    ],
  },
  {
    stepNumber: 4,
    slug: 'food-pantries',
    title: 'Find Food Pantries Near You',
    subtitle: 'Southeast Nashville, Antioch, and Greater Nashville grocery support',
    summary:
      'Local partner pantries near Creekside, Whitaker, and Benzing provide free groceries, produce, and wrap-around services. Always call ahead to confirm appointment slots.',
    checklist: [
      'Call ahead or register online before heading to a pantry.',
      'Bring reusable bags and a photo ID / proof of address.',
      'Ask your house manager or caseworker about a referral to The Store on 12th Ave South.',
    ],
    searchQueryHint: 'Current pickup hours for The Branch of Nashville Antioch and Nourish Food Bank Glencliff',
    mapsQueryHint: 'Food pantries near 37211 Nashville and 37013 Antioch TN',
    resources: [
      {
        name: 'The Branch of Nashville',
        address: '4016 Nolensville Pike / Antioch area, TN 37013',
        url: 'https://www.thebranchofnashville.org/',
        notes: 'One of the closest and most active pantries serving Southeast Nashville; pickup generally by appointment.',
      },
      {
        name: 'Nourish Food Bank — Glencliff',
        address: '416 E Thompson Ln, Nashville, TN 37211',
        phone: '615-971-7376',
        notes: 'Located right in 37211; distribution typically Tuesday evenings and Saturday afternoons.',
      },
      {
        name: 'Helping Hands Organization',
        address: '550 Harding Pl, Suite E106, Nashville, TN 37211',
        phone: '615-582-1900',
        notes: 'Serves the Harding Place / 37211 area. Call ahead for hours and eligibility.',
      },
      {
        name: 'Second Harvest Food Bank of Middle Tennessee',
        address: '331 Great Circle Rd, Nashville, TN 37228',
        phone: '615-329-3491',
        url: 'https://www.secondharvestmidtn.org/',
        notes: 'Regional hub with an online locator for hundreds of partner pantries.',
      },
      {
        name: 'Jesus Provisions Ministries',
        address: '505 Sunset Court, Mt. Juliet, TN 37122',
        phone: '615-424-9422',
        url: 'https://www.jesusprovisions.org/schedule-a-care-package',
        notes: 'Food box pickups by appointment only — register online.',
      },
      {
        name: 'The Store',
        address: '2009 12th Avenue South, Nashville, TN 37204',
        phone: '615-460-8331',
        url: 'https://thestore.org/',
        notes: 'Grocery-store model with meats, dairy, produce, plus job & budgeting help. Requires partner agency referral for a 1-year term.',
      },
    ],
  },
  {
    stepNumber: 5,
    slug: 'bus-stop',
    title: 'Find the Closest WeGo Bus Stop',
    subtitle: 'Plan daily commutes to work, staffing agencies, and meetings',
    summary:
      'Use WeGo Trip Planner on your phone or library computer to enter your house address and destination for exact walking directions, route numbers, and live departures.',
    checklist: [
      'Open wegotransit.com Trip Planner or Google Maps Transit mode.',
      'Save your closest stop along Nolensville Pike (Route 52) or Murfreesboro Pike (Route 55).',
      'Give yourself a 15-minute buffer before work shifts and mandatory house meetings.',
    ],
    searchQueryHint: 'WeGo Public Transit Route 52 Nolensville Pike and Route 55 Murfreesboro Pike schedules',
    mapsQueryHint: 'WeGo bus stops near 5169 Whitaker Dr and 3913 Creekside Dr Nashville TN',
    resources: [
      {
        name: 'WeGo Public Transit Trip Planner',
        url: 'https://www.wegotransit.com/',
        notes: 'Interactive route maps, real-time bus arrivals, fares, and accessibility guides.',
      },
    ],
  },
  {
    stepNumber: 6,
    slug: 'wego-link',
    title: 'WeGo Link — Discounted Uber to the Bus Stop',
    subtitle: 'Ride to and from select fixed-route bus stops for just a couple of dollars',
    summary:
      'Through WeGo’s partnership with Uber, riders in designated WeGo Link zones along Routes 6, 23, 52 (Nolensville Pike), 55 (Murfreesboro Pike), and 56 can connect between home and bus stops at steep discounts.',
    checklist: [
      'Download your reusable voucher at t.uber.com/WeGoLink.',
      'Check if your pickup and bus stop are inside a WeGo Link zone on WeGoTransit.com.',
      'Schedule rides during WeGo bus service hours via the Uber app (or call 615-844-3399 for cash/wheelchair accessible rides).',
    ],
    searchQueryHint: 'Nashville WeGo Link Uber voucher zones and current rider copay cost',
    mapsQueryHint: 'WeGo transit stops along Nolensville Pike and Murfreesboro Pike Nashville TN',
    resources: [
      {
        name: 'WeGo Link Reusable Uber Voucher',
        phone: '615-844-3399 (Mobility Solutions for cash or wheelchair access)',
        url: 'https://www.wegotransit.com/ride/transit-services/wego-link/',
        notes: 'Voucher link: t.uber.com/WeGoLink. Rides must begin or end at designated fixed-route stops.',
      },
    ],
  },
  {
    stepNumber: 7,
    slug: 'employment',
    title: 'Find Employment Near You (Within 7 Business Days)',
    subtitle: 'Day-labor staffing agencies (same/next-day pay) & 37211 / Antioch employers',
    summary:
      'Residents must secure employment within 7 business days of move-in. Temporary staffing agencies bridge the 2–3 week gap before a permanent paycheck arrives. Apply to at least 5 places and follow up within 24–48 hours.',
    checklist: [
      'Bring valid photo ID and Social Security card (if available), work boots, and clean work clothes.',
      'Arrive early — day-labor branches assign shifts early in the morning.',
      'Apply to 5–10 openings per week and call back within 48 hours.',
      'Confirm same-day or next-day pay card options before accepting a shift.',
    ],
    searchQueryHint: 'Nashville staffing agencies hiring immediately same day pay 37211 Antioch',
    mapsQueryHint: 'Staffing agencies and warehouse employers near 37211 Nashville TN',
    resources: [
      {
        name: 'Staff Zone',
        address: '271 Hermitage Ave, Nashville, TN 37210',
        phone: '615-242-9663',
        notes: 'Construction, flagger staffing, general labor, and daily work opportunities.',
      },
      {
        name: 'PeopleReady (JobStack App)',
        address: '402 Royal Pkwy, Nashville, TN 37214',
        phone: '(615) 781-6111',
        notes: 'Construction, hospitality, event setup, moving, and general labor; many shifts offer next-day pay.',
      },
      {
        name: 'Luxor Staffing',
        address: '417 Harding Pl, Nashville, TN 37211',
        phone: '(615) 301-1798',
        notes: 'Right in 37211 — warehouse, manufacturing, forklift, and general labor.',
      },
      {
        name: 'Anchor Employment Services',
        address: '555 Marriott Dr, Suite 315, Nashville, TN 37214',
        phone: '(615) 288-1122',
        notes: 'Light industrial, warehouse, and production roles.',
      },
      {
        name: 'Employbridge (ProLogistix / ResourceMFG / Hire Dynamics)',
        address: '4838 Elm Hill Pike, Nashville, TN 37214',
        phone: '(615) 885-6500',
        notes: 'One of Nashville’s largest warehouse, logistics, and manufacturing staffing networks.',
      },
      {
        name: 'HotelPro Nashville',
        address: '1161 Murfreesboro Pike, Nashville, TN 37217',
        phone: '(615) 691-0625',
        notes: 'Hotel housekeeping, banquet servers, dishwashers, and event staff.',
      },
      {
        name: 'Nearby 37211 & Antioch Direct Employers',
        address: 'Food Lion (936 Richards Rd) · Amazon STN1 (10 Dell Pkwy) · Grayland Distribution (3868 Logistics Way) · Hester & Cook (Eugenia Ave) · Conklin Metal Industries · Five Star Food Service · Kano Laboratories · Purity Dairy · Kroger · Walmart · FedEx · Capstone Logistics',
        notes: 'Frequently hire entry-level warehouse, fulfillment, retail, grocery, and restaurant crews year-round.',
      },
    ],
  },
  {
    stepNumber: 8,
    slug: 'meetings-guide',
    title: 'Find Recovery Meetings Near You (AA / NA / CA)',
    subtitle: '5 signed meetings/week (3/week after 12 months sobriety)',
    summary:
      'Use the interactive Meetings map in this app, the Middle Tennessee AA Central Office directory, or the free Meeting Guide smartphone app. Always carry your meeting sheet and have the chairperson sign it.',
    checklist: [
      'Download the free Meeting Guide app (iOS & Android) or search our Meetings tab.',
      'Visit Last Stop Club (2122 Utopia Ave) — multiple daily AA meetings near 37211.',
      'Have the meeting chairperson sign your attendance sheet at every meeting.',
      'Submit your signed sheet weekly during your mandatory house meeting.',
    ],
    searchQueryHint: 'Nashville Middle Tennessee AA NA CA recovery meetings schedule 37211 Last Stop Club',
    mapsQueryHint: 'Last Stop Club 2122 Utopia Ave Nashville TN and Middle Tennessee AA Central Office',
    resources: [
      {
        name: 'Last Stop Club',
        address: '2122 Utopia Ave, Nashville, TN 37211',
        phone: '615-454-2914',
        notes: 'Highly active recovery clubhouse near Creekside & Whitaker. Hosts Mid-Day Group (daily noon), Unity Group, Woodbine Group, Nashville Midnight, and Sunday Night meetings.',
      },
      {
        name: 'Middle Tennessee AA Central Office',
        address: '417 Welshwood Dr, Suite 207, Nashville, TN 37211',
        phone: '615-831-1050',
        url: 'https://aanashville.org/',
        notes: 'Official searchable Nashville/Middle Tennessee AA meeting directory and 24-hour hotline.',
      },
      {
        name: 'Narcotics Anonymous — Middle Tennessee Area',
        url: 'https://www.namidtn.org/',
        notes: 'Searchable Nashville & Antioch NA meeting listings.',
      },
      {
        name: 'Cocaine Anonymous — Tennessee Area',
        url: 'https://ca.org/meetings/',
        notes: 'All-addictions 12-step fellowship meetings in Greater Nashville.',
      },
    ],
  },
  {
    stepNumber: 9,
    slug: 'sponsor-12-steps',
    title: 'Find a Sponsor & Work the 12 Steps',
    subtitle: 'Required within 14 days of move-in — meetings connect you, steps change you',
    summary:
      'Recovery is more than abstaining from substances; it is learning to live with honesty, responsibility, humility, and service. Provide your sponsor’s name, phone number, and home group to your House Manager within 14 days.',
    checklist: [
      'Listen closely in meetings for someone who has solid sobriety and lives the solution.',
      'Introduce yourself after the meeting and let others know you are looking for a sponsor.',
      'Watch when the chair asks available sponsors to raise their hands — talk to 2–3 people and exchange numbers.',
      'Call your sponsor regularly before making tough decisions — not only after.',
    ],
    searchQueryHint: 'Alcoholics Anonymous 12 Steps sponsorship pamphlet questions and guidance',
    mapsQueryHint: 'AA clubhouses and recovery centers near Nashville TN 37211',
    resources: [
      {
        name: 'Sponsorship 14-Day House Standard',
        notes: 'Share your sponsor’s name, phone number, and home group with your House Manager within 14 days of move-in.',
      },
    ],
  },
  {
    stepNumber: 10,
    slug: 'good-member',
    title: '12 Principles of a Good Sober Living Member',
    subtitle: 'Building a safe, respectful, accountable brotherhood at Dry Ground',
    summary:
      'Living in a structured recovery home strengthens both your own sobriety and everyone around you.',
    checklist: [
      '1. Follow the House Rules — meetings, curfews, chores, and drug tests protect everyone.',
      '2. Be Honest — speak up early if you are struggling or made a mistake.',
      '3. Keep Your Living Space Clean — make your bed and tidy your area before leaving each day.',
      '4. Attend Recovery Meetings Consistently — keep recovery your #1 priority.',
      '5. Respect Other Residents — keep your own side of the street clean; bring concerns to the House Manager.',
      '6. Pay Rent and Fees on Time — every Friday by 8:00 PM.',
      '7. Communicate Effectively — text/call your House Manager promptly if issues arise.',
      '8. Stay Productive — work, volunteer, or job-search 8 AM – 5 PM if unemployed.',
      '9. Avoid Negative Influences — protect your sobriety from risky people and places.',
      '10. Be Willing to Help Others — welcome new residents and lead by example.',
      '11. Practice Gratitude — recognize how far you have come.',
      '12. Remember Why You’re Here — ask: "Does this support my recovery?"',
    ],
    searchQueryHint: 'TN-ARR Tennessee Alliance of Recovery Residences standards and resident rights',
    mapsQueryHint: 'Dry Ground Recovery Nashville TN residences',
    resources: [
      {
        name: 'Tennessee Alliance of Recovery Residences (TN-ARR)',
        url: 'https://www.tnarr.org/file-a-grievance',
        notes: 'External resident grievance and recovery residence standards resource.',
      },
    ],
  },
];

export interface HandbookSection {
  number: string;
  title: string;
  body: string[];
  policyNote?: string;
}

export const RESIDENT_HANDBOOK_V1_1_SECTIONS: HandbookSection[] = [
  {
    number: '1',
    title: 'Program Overview',
    body: [
      'Dry Ground Recovery Housing LLC operates 3 structured sober living residences in Greater Nashville: 3913 Creekside Drive (Nashville 37211), 5169 Whitaker Drive (Nashville 37211), and 83 Benzing Road (Antioch 37013).',
      'Residency is program-based, not tenancy-based. Each resident receives one bed, one dresser, under-bed storage tubs, and hanging closet space, and is responsible for keeping their area clean and orderly.',
    ],
  },
  {
    number: '2',
    title: 'Core Principles: Abstinence, Testing, 12-Step & Employment',
    body: [
      'Complete Abstinence: Zero tolerance for illegal drugs, alcohol, Kratom, Delta-8/THC, synthetic substances, or unapproved mood-altering products.',
      'Drug & Alcohol Testing: Supervised screening at intake, randomly upon request, and immediately upon returning from any approved overnight pass. Refusal, tampering, or evasion results in immediate discharge.',
      '12-Step Participation: Minimum 5 verified meetings per week (minimum 3/week after 12 months continuous sobriety), signed chairperson meeting sheet turned in at the mandatory weekly house meeting, and a 12-step sponsor within 14 days of move-in.',
      'Employment: Obtain employment within 7 business days of move-in. Unemployed residents (or residents not current on rent) must be out of the house between 8:00 AM and 5:00 PM actively seeking work or attending recovery meetings.',
    ],
  },
  {
    number: '3',
    title: 'Curfew & Quiet Hours Policy',
    body: [
      'First 30 Days: Sunday–Thursday 9:00 PM · Friday–Saturday 10:00 PM.',
      '2 Months – 6 Months: Sunday–Thursday 10:00 PM · Friday–Saturday 11:00 PM.',
      '7 Months+: Monday–Sunday 12:00 AM.',
      'Curfew also serves as house quiet hours. After curfew, keep noise to an absolute minimum, do not watch TV in shared bedrooms, and use Bluetooth headphones whenever possible.',
    ],
    policyNote: 'Posted house notice reminds all residents that general quiet hours begin at 9:00 PM Sun–Thu and 10:00 PM Fri–Sat.',
  },
  {
    number: '4',
    title: 'Household Responsibilities & Deep Cleaning',
    body: [
      'Make your bed and clean your personal area before leaving the house every day.',
      'Complete assigned weekly chores properly and on time. Wash and return dishes immediately after cooking; label all personal food items.',
      'Participate in scheduled Monthly Deep Cleaning inspected by the House Manager.',
    ],
  },
  {
    number: '5',
    title: 'House Authority & Chain of Command',
    body: [
      'The House Manager is the designated authority in the residence. Direct day-to-day operational questions to your House Manager first; they escalate to Jon Boucher or Charley Moore when needed.',
      'Keep your own "side of the street" clean — refrain from correcting other residents and bring concerns privately to the House Manager. Confidential grievances against house leadership route directly to Central Administration.',
    ],
  },
  {
    number: '6',
    title: 'Visitors & Relationships',
    body: [
      'No visitors are permitted on the property at any time. Drop-offs and pick-ups must stay at the front street curb without loitering.',
      'Exceptions: pre-approved sponsor visits and immediate family visits while the House Manager is present.',
      'Romantic or sexual relationships between residents are strictly prohibited.',
    ],
  },
  {
    number: '7',
    title: 'Overnight Pass Policy',
    body: [
      'Overnight passes are a privilege — not permitted within the first 30 days of residency.',
      'Submit requests at least 24 hours in advance (and no later than Thursday for weekend passes), including your plans, destination city, and an emergency contact phone number of someone you will be with.',
      'Approval is at the House Manager’s discretion based on good standing; drug/alcohol screening is required upon return.',
    ],
  },
  {
    number: '8',
    title: 'Financial Responsibilities',
    body: [
      'Weekly rent ranges $200 – $225 depending on house and room, due every Friday by 8:00 PM in advance for the upcoming week.',
      'Move-in total: $200–$225 First Week’s Rent + $100 Drug Testing Supplies ($300–$325 total due at move-in).',
      'Advance rent and program fees are non-refundable in the event of discharge.',
    ],
  },
  {
    number: '9',
    title: 'Cause for Immediate Termination',
    body: [
      'Substance use/possession/distribution, test tampering or refusal, violence/threats, weapons, theft or property damage, harassment/discrimination, dishonesty during intake, repeated meeting/curfew/sponsorship violations, illegal activity, unauthorized guests, or refusal to follow House Manager direction.',
    ],
  },
  {
    number: '10',
    title: 'Non-Tenancy, Discharge & Liability Waiver (Sections 10–12)',
    body: [
      'Program residency is not a residential lease under TURLTA; residents are program participants and guests.',
      'Upon discharge, occupancy rights cease and residents have one (1) hour to gather belongings and vacate peacefully.',
      'Residents assume personal responsibility for their actions, sobriety, and personal belongings.',
    ],
  },
];

export const FULL_HANDBOOK_MARKDOWN = `# Dry Ground Recovery Resident Handbook (v1.1 · Effective 11.1.26)

Welcome to Dry Ground Recovery Housing LLC. Dry Ground exists to provide a safe, structured, and accountable sober living environment for men committed to recovery from drug and alcohol addiction.

${RESIDENT_HANDBOOK_V1_1_SECTIONS.map(
  (s) => `## ${s.number}. ${s.title}\n${s.body.map((b) => `- ${b}`).join('\n')}`
).join('\n\n')}

## Posted House Rules Summary
- Signed meeting sheets are mandatory — if you lose your sheet, attend 5 new signed meetings.
- Clean your area and make your bed before leaving each day.
- If unemployed or not current on rent, be out of the house between 8:00 AM and 5:00 PM looking for employment or attending recovery meetings.
`;

export interface NashvilleMeetingSeed {
  id: string;
  name: string;
  fellowship: 'AA' | 'NA' | 'CA';
  venue: string;
  address: string;
  lat: number;
  lng: number;
  days: string[];
  time: string;
  format: string;
  openToPublic: boolean;
  phone?: string;
  notes: string;
}

export const NASHVILLE_MEETINGS_DIRECTORY: NashvilleMeetingSeed[] = [
  {
    id: 'lsc-noon',
    name: 'Mid-Day Group — Last Stop Club',
    fellowship: 'AA',
    venue: 'Last Stop Club',
    address: '2122 Utopia Ave, Nashville, TN 37211',
    lat: 36.1102,
    lng: -86.7438,
    days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    time: '12:00 PM',
    format: 'Open · Discussion',
    openToPublic: true,
    phone: '615-454-2914',
    notes: 'Handbook featured 37211 recovery clubhouse — easiest walk/short ride from Creekside & Whitaker.',
  },
  {
    id: 'lsc-unity',
    name: 'Unity Group — Last Stop Club',
    fellowship: 'AA',
    venue: 'Last Stop Club',
    address: '2122 Utopia Ave, Nashville, TN 37211',
    lat: 36.1104,
    lng: -86.7434,
    days: ['Mon', 'Wed', 'Fri'],
    time: '7:00 PM',
    format: 'Open · Big Book / Speaker',
    openToPublic: true,
    phone: '615-454-2914',
    notes: 'Strong sponsorship pool; chairs regularly sign Dry Ground meeting sheets.',
  },
  {
    id: 'lsc-woodbine',
    name: 'Woodbine Group — Last Stop Club',
    fellowship: 'AA',
    venue: 'Last Stop Club',
    address: '2122 Utopia Ave, Nashville, TN 37211',
    lat: 36.1099,
    lng: -86.7441,
    days: ['Tue', 'Thu', 'Sun'],
    time: '6:30 PM',
    format: 'Open · Step Study',
    openToPublic: true,
    phone: '615-454-2914',
    notes: 'Step-focused meeting welcoming newcomers in early recovery.',
  },
  {
    id: 'aa-central',
    name: 'Middle Tennessee AA Central Office',
    fellowship: 'AA',
    venue: 'AA Central Office Suite 207',
    address: '417 Welshwood Dr, Suite 207, Nashville, TN 37211',
    lat: 36.0772,
    lng: -86.7279,
    days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    time: '9:00 AM – 4:30 PM (Directory & Literature)',
    format: 'Literature · Meeting Lists · Hotline',
    openToPublic: true,
    phone: '615-831-1050',
    notes: 'Pick up Big Books, printed schedules, and newcomer packets right in 37211.',
  },
  {
    id: 'na-antioch',
    name: 'New Way of Living — Antioch NA',
    fellowship: 'NA',
    venue: 'Antioch Community Fellowship Hall',
    address: '5260 Hickory Hollow Pkwy Area, Antioch, TN 37013',
    lat: 36.0462,
    lng: -86.6579,
    days: ['Mon', 'Thu', 'Sat'],
    time: '7:00 PM',
    format: 'Open · Basic Text / Discussion',
    openToPublic: true,
    notes: 'Convenient for Benzing Road residents; verify current room via namidtn.org.',
  },
  {
    id: 'na-south',
    name: 'Recovery on Nolensville — NA',
    fellowship: 'NA',
    venue: 'South Nashville Recovery Annex',
    address: '380 Thompson Ln Area, Nashville, TN 37211',
    lat: 36.1154,
    lng: -86.7465,
    days: ['Tue', 'Fri', 'Sun'],
    time: '7:30 PM',
    format: 'Open · Candlelight / Step Study',
    openToPublic: true,
    notes: 'Accessible via WeGo Route 52 Nolensville Pike.',
  },
  {
    id: 'ca-nashville',
    name: 'Solution in Action — Nashville CA',
    fellowship: 'CA',
    venue: 'South Metro Fellowship Room',
    address: '550 Harding Pl Area, Nashville, TN 37211',
    lat: 36.0853,
    lng: -86.7161,
    days: ['Wed', 'Sat'],
    time: '7:00 PM',
    format: 'Open · Big Book / All Addictions',
    openToPublic: true,
    notes: 'Welcomes anyone seeking freedom from cocaine and all other mind-altering substances.',
  },
];

export const FOUNDER_STORY = {
  founderName: 'Jon Boucher',
  founderRole: 'Founder & Director',
  recoveryDate: 'November 2, 2020',
  websiteUrl: 'https://www.drygroundrecovery.com/',
  headline: 'From survival to service.',
  quote: 'From chaos to stability. From addiction to purpose.',
  subquote:
    'An environment built around second chances, structure, compassion, and meaningful opportunities to rebuild.',
  paragraphs: [
    'On Dry Ground Recovery’s official website, founder Jon Boucher shares that his personal recovery journey began on November 2, 2020.',
    'Through volunteering and mentoring men incarcerated at the Williamson County Jail, Jon saw firsthand how often people leaving treatment or jail wanted to stay sober—but lacked safe, structured housing, brotherhood, and a practical roadmap for getting an ID, a bus pass, a job, and a sponsor.',
    'Dry Ground Recovery Housing LLC grew into three structured men’s residences across Greater Nashville—Creekside, Whitaker, and Benzing—built on clear accountability, mutual respect, 12-step fellowship, and helping every man stand on solid ground one day at a time.',
  ],
};
