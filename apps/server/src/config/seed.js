import User from '../models/User.js';

/**
 * Seed initial development demo users if the database is fresh.
 * Provides realistic demo credentials for Advocate, Student, Citizen, and Admin.
 */
export const seedInitialUsers = async () => {
  try {
    const count = await User.countDocuments();
    if (count > 0) {
      return; // Database already seeded or has existing users
    }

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
      await User.create({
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
    }

    console.log('[Seed] Successfully seeded 4 demo accounts (Lawyer, Law Student, Citizen, Admin).');
  } catch (error) {
    console.error('[Seed Error] Failed to seed initial users:', error.message);
  }
};

export default seedInitialUsers;
