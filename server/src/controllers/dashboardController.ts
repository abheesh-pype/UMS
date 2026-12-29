// @ts-nocheck
import { Response } from 'express';
import { AuthRequest } from '../middleware/auth.js';
import prisma from '../lib/prisma.js';
import { runUnscoped } from '../lib/tenant.js';
import { asyncHandler } from '../utils/asyncHandler.js';

// Aggregate counts for the Super Admin overview charts. No personal data is returned.
// Pass no organization to count every university together.
const getSuperadminOverview = async (organizationId?: string) => {
  const now = new Date();
  const months = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1)));
  const scope = organizationId ? { organizationId } : {};
  const monthKey = (date: Date) => date.toISOString().slice(0, 7);

  const [students, studyCenters, programs, staff, recent, enrollmentGroups, centerGroups] = await Promise.all([
    prisma.student.count({ where: scope }),
    prisma.studyCenter.count({ where: scope }),
    prisma.program.count({ where: scope }),
    prisma.user.count({ where: { ...scope, status: 'active', NOT: { role: { in: ['student', 'center_admin', 'superadmin'] } } } }),
    prisma.enrollment.findMany({ where: { ...scope, createdAt: { gte: months[0] } }, select: { createdAt: true } }),
    prisma.enrollment.groupBy({ by: ['status'], where: scope, _count: { _all: true } }),
    prisma.studyCenter.groupBy({ by: ['status'], where: scope, _count: { _all: true } }),
  ]);

  // Folds raw statuses into the few stages shown on the chart; unlisted ones count as "Other".
  const bucket = (groups: any[], stages: Record<string, string[]>) => {
    const totals: Record<string, number> = Object.fromEntries(Object.keys(stages).map(label => [label, 0]));
    for (const group of groups) {
      const label = Object.keys(stages).find(key => stages[key].includes(group.status)) || 'Other';
      totals[label] = (totals[label] || 0) + group._count._all;
    }
    return Object.entries(totals).map(([label, count]) => ({ label, count }));
  };

  return {
    totals: { students, studyCenters, programs, staff },
    admissionsByMonth: months.map(month => ({
      month: monthKey(month),
      count: recent.filter(item => monthKey(item.createdAt) === monthKey(month)).length,
    })),
    admissionsByStage: bucket(enrollmentGroups, {
      'Operations review': ['pending_doc_review', 'document_review', 'submitted'],
      'Finance review': ['pending_finance_review', 'finance_review', 'payment_pending'],
      'Enrolled': ['enrolled'],
      'Rejected': ['department_rejected', 'finance_rejected', 'university_rejected', 'rejected'],
    }),
    centersByStatus: bucket(centerGroups, {
      'Active': ['active'],
      'In verification': ['pending', 'pending_verification', 'ops_resubmitted', 'pending_payment', 'finance_resubmitted'],
      'Rejected': ['ops_rejected', 'finance_rejected', 'rejected_from_finance', 'rejected'],
      'Suspended': ['suspended'],
    }),
  };
};

export const getDashboardMetrics = asyncHandler(async (req: AuthRequest, res: Response) => {
  const organizationId = req.user.organizationId;
  const role = req.user.role;

  const metrics: any = {};

  if (role === 'superadmin') {
    metrics.totalOrganizations = await prisma.organization.count();
    metrics.activeOrganizations = await prisma.organization.count({ where: { status: 'active' as any } });
    // A superadmin with no university of their own oversees all of them
    const ownUniversity = await prisma.university.findFirst({ where: { organizationId }, select: { id: true } });
    metrics.overview = ownUniversity
      ? await getSuperadminOverview(organizationId)
      : await runUnscoped(async () => await getSuperadminOverview());
  }

  if (role !== 'superadmin') {
    metrics.totalEmployees = await prisma.user.count({
      where: { 
        organizationId: organizationId, 
        status: 'active',
        NOT: { role: { in: ['student', 'center_admin', 'superadmin'] } } 
      }
    });
    metrics.totalStudents = await prisma.student.count({ where: { organizationId: organizationId } });
    metrics.totalCenters = await prisma.studyCenter.count({ where: { organizationId: organizationId } });
    metrics.activeCenters = await prisma.studyCenter.count({ where: { organizationId: organizationId, status: 'active' as any } });
    metrics.totalDepartments = await prisma.department.count({ where: { organizationId: organizationId } });
    metrics.totalPrograms = await prisma.program.count({ where: { organizationId: organizationId } });
    metrics.totalOrganizations = await prisma.university.count({ where: { organizationId: organizationId } });
    
    // Pipeline stats
    metrics.totalLeads = await prisma.lead.count({ where: { organizationId: organizationId } });
    metrics.pendingApplications = await prisma.enrollment.count({ 
      where: { organizationId: organizationId, status: { in: ['submitted', 'document_review'] } as any } 
    });
    metrics.verifiedApplications = await prisma.enrollment.count({ 
      where: { organizationId: organizationId, status: 'finance_review' as any } 
    });
    metrics.enrolledStudents = await prisma.enrollment.count({ 
      where: { organizationId: organizationId, status: 'enrolled' as any } 
    });

    // Urgent actions
    const urgentActions = [];
    if (metrics.pendingApplications > 0) {
      urgentActions.push({
        type: 'warning',
        title: 'Pending Enrollments Review',
        desc: `${metrics.pendingApplications} student enrollment(s) are pending document verification.`,
        btnText: 'Review Now',
        tab: 'enrollment_review'
      });
    }
    metrics.urgentActions = urgentActions;
  }

  if (['hr_admin', 'ceo', 'org_admin'].includes(role)) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    metrics.presentToday = await prisma.attendance.count({ where: { organizationId: organizationId, date: today, status: 'present' as any } });
    metrics.onLeave = await prisma.attendance.count({ where: { organizationId: organizationId, date: today, status: 'leave' as any } });
    
    metrics.absentToday = Math.max(0, (metrics.totalEmployees || 0) - metrics.presentToday - metrics.onLeave);

    metrics.pendingLeaves = await prisma.leaveRequest.count({ where: { organizationId: organizationId, status: 'pending' as any } });
    metrics.totalVacancies = await prisma.vacancy.count({ where: { organizationId: organizationId, status: 'open' as any } });
  }

  if (['finance_admin', 'ceo', 'org_admin'].includes(role)) {
    const invoices = await prisma.invoice.findMany({ where: { organizationId: organizationId, status: 'paid' as any }, select: { total: true } });
    metrics.totalRevenue = invoices.reduce((sum, inv) => sum + inv.total, 0);
    metrics.pendingInvoices = await prisma.invoice.count({ where: { organizationId: organizationId, status: { in: ['draft', 'sent'] } } });
    metrics.totalPayments = await prisma.paymentEntry.count({ where: { organizationId: organizationId } });
    metrics.pendingExpenses = await prisma.expenseClaim.count({ where: { organizationId: organizationId, status: 'pending' as any } });
    metrics.pendingWalletTopUps = await prisma.walletTopUp.count({ where: { organizationId: organizationId, status: 'pending' as any } });
    metrics.pendingEnrollments = await prisma.enrollment.count({ where: { organizationId: organizationId, status: 'finance_review' as any } });
    metrics.pendingCenters = await prisma.studyCenter.count({ where: { organizationId: organizationId, status: 'pending_payment' as any } });
  }

  if (['sales_admin', 'ceo'].includes(role)) {
    metrics.totalLeads = await prisma.lead.count({ where: { organizationId: organizationId } });
    metrics.convertedLeads = await prisma.lead.count({ where: { organizationId: organizationId, status: 'converted' as any } });
  }

  if (role !== 'superadmin') {
    const taskWhere: any = { organizationId: organizationId };
    if (role === 'employee') taskWhere.assignedTo = req.user.id;

    metrics.pendingTasks = await prisma.task.count({ where: { ...taskWhere, status: 'pending' as any } });
    metrics.completedTasks = await prisma.task.count({ where: { ...taskWhere, status: 'completed' as any } });
  }

  if (role === 'ceo') {
    metrics.activeEscalations = await prisma.escalation.count({ where: { organizationId: organizationId, status: 'active' as any } });
  }

  res.status(200).json({ success: true, data: metrics });
});
