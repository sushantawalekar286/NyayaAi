import User from '../models/User.js';
import Case from '../models/Case.js';
import CaseMember from '../models/CaseMember.js';
import Document from '../models/Document.js';
import EvidenceItem from '../models/EvidenceItem.js';
import TimelineEvent from '../models/TimelineEvent.js';

/**
 * Seed initial development demo users and sample case dossiers if the database is fresh.
 */
export const seedInitialUsers = async () => {
  try {
    const userCount = await User.countDocuments();
    let lawyerUser = null;
    let studentUser = null;

    if (userCount === 0) {
      console.log('[Seed] Seeding initial development demo accounts...');

      const demoUsers = [
        {
          fullName: 'Adv. Rajeshwar Sharma',
          email: 'r.sharma@delhibar.org.in',
          password: 'Advocate@2024',
          role: 'Lawyer',
          enrollmentNumber: 'D/1482/2016',
          barCouncil: 'Bar Council of Delhi',
          courtAffiliations: ['High Court of Delhi', 'Supreme Court of India'],
          phoneNumber: '+919811243210',
          preferredLanguage: 'en',
          isActive: true,
          isVerified: true,
        },
        {
          fullName: 'Ananya Mukherjee',
          email: 'ananya.m@nludelhi.ac.in',
          password: 'LawStudent@2024',
          role: 'Law Student',
          institutionName: 'National Law University Delhi',
          phoneNumber: '+919822334455',
          preferredLanguage: 'en',
          isActive: true,
          isVerified: true,
        },
        {
          fullName: 'Kavita Singh',
          email: 'kavita.s@gmail.com',
          password: 'Citizen@2024',
          role: 'Citizen',
          phoneNumber: '+919899887766',
          preferredLanguage: 'hi',
          isActive: true,
          isVerified: true,
        },
        {
          fullName: 'NyayaAI Administrator',
          email: 'admin@nyaya-ai.gov.in',
          password: 'AdminMaster@2024',
          role: 'Admin',
          phoneNumber: '+919800112233',
          preferredLanguage: 'en',
          isActive: true,
          isVerified: true,
        },
      ];

      for (const u of demoUsers) {
        const passwordHash = await User.hashPassword(u.password);
        const created = await User.create({
          fullName: u.fullName,
          email: u.email,
          passwordHash,
          role: u.role,
          enrollmentNumber: u.enrollmentNumber,
          barCouncil: u.barCouncil,
          courtAffiliations: u.courtAffiliations || [],
          institutionName: u.institutionName,
          phoneNumber: u.phoneNumber,
          preferredLanguage: u.preferredLanguage,
          isActive: u.isActive,
          isVerified: u.isVerified,
        });

        if (u.role === 'Lawyer') lawyerUser = created;
        if (u.role === 'Law Student') studentUser = created;
      }
      console.log('[Seed] Successfully seeded 4 demo accounts (Lawyer, Law Student, Citizen, Admin).');
    } else {
      lawyerUser = await User.findOne({ email: 'r.sharma@delhibar.org.in' });
      studentUser = await User.findOne({ email: 'ananya.m@nludelhi.ac.in' });
    }

    // Seed sample case dossiers if none exist
    const caseCount = await Case.countDocuments();
    if (caseCount === 0 && lawyerUser) {
      console.log('[Seed] Seeding sample case workspaces...');

      // Sample Case 1: Commercial Arbitration
      const case1 = await Case.create({
        ownerId: lawyerUser._id,
        caseRefNumber: 'NY-2024-DEL-0842',
        title: 'Sharma Infratech Pvt Ltd v. National Highways Authority of India',
        court: 'High Court of Delhi (Commercial Division)',
        caseType: 'Commercial Arbitration',
        status: 'In Hearing',
        clientName: 'Sharma Infratech Pvt Ltd',
        opposingParty: 'National Highways Authority of India (NHAI)',
        judgeName: "Hon'ble Mr. Justice Sanjeev Sachdeva",
        nextHearingDate: new Date('2024-11-28T10:30:00.000Z'),
        description: 'Petition under Section 34 of Arbitration Act against award dated 15.02.2024.',
        isArchived: false,
      });

      // Sample Case 2: Criminal BNS
      const case2 = await Case.create({
        ownerId: lawyerUser._id,
        caseRefNumber: 'NY-2024-DEL-1092',
        title: 'State of NCT of Delhi v. Mohit Verma & Ors.',
        court: 'Patiala House District Courts, New Delhi',
        caseType: 'Criminal',
        status: 'Active',
        clientName: 'Mohit Verma (Accused No. 1)',
        opposingParty: 'State (NCT of Delhi - Police Station Connaught Place)',
        judgeName: 'Additional Sessions Judge, New Delhi',
        nextHearingDate: new Date('2024-12-05T11:00:00.000Z'),
        description: 'Regular bail application under Section 480 BNSS 2023 for alleged cyber offence.',
        isArchived: false,
      });

      // Add collaborator (Student as paralegal on Case 1)
      if (studentUser) {
        await CaseMember.create({
          caseId: case1._id,
          userId: studentUser._id,
          role: 'paralegal',
          permissions: ['view_documents', 'view_research'],
          invitedBy: lawyerUser._id,
          status: 'Accepted',
        });
      }

      // Sample Documents for Case 1
      const doc1 = await Document.create({
        caseId: case1._id,
        ownerId: lawyerUser._id,
        fileName: 'Commercial_Concession_Agreement_NHAI.pdf',
        fileSizeBytes: 3565120,
        mimeType: 'application/pdf',
        storageKey: `user-documents/${lawyerUser._id}/${case1._id}/doc_001/Agreement.pdf`,
        pageCount: 42,
        sha256Hash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        status: 'uploaded',
      });

      // Sample Evidence for Case 1
      await EvidenceItem.create({
        caseId: case1._id,
        documentId: doc1._id,
        exhibitNumber: 'Exhibit P-1',
        title: 'Original EPC Concession Agreement dated 12.04.2021',
        evidenceType: 'Contract',
        admissibilityStatus: 'Admitted',
        bsaCertificateRequired: false,
        bsaCertificatePresent: false,
        custodyLocation: 'Original in Delhi High Court Safe Vault',
      });

      // Timeline events for Case 1
      await TimelineEvent.create({
        caseId: case1._id,
        eventDate: new Date('2024-05-12T09:00:00.000Z'),
        title: 'Section 34 Petition Registered',
        description: 'Commercial arbitration appeal docket opened on NyayaAI.',
        eventType: 'Pleading Filed',
        orderSummary: 'Caveat lodged by respondent NHAI.',
      });

      await TimelineEvent.create({
        caseId: case1._id,
        eventDate: new Date('2024-11-28T10:30:00.000Z'),
        title: 'Final Arguments Listed',
        description: 'Oral arguments on patent illegality and liquidated damages clause.',
        eventType: 'Hearing',
      });

      console.log('[Seed] Successfully seeded sample litigation dossiers and evidence.');
    }
  } catch (error) {
    console.error('[Seed Error] Failed to seed data:', error.message);
  }
};

export default seedInitialUsers;
