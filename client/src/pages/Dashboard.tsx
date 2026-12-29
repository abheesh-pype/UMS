import { SuperadminComplaintsPanel } from '@/components/panels/SuperadminComplaintsPanel';
import { useState, useEffect, lazy } from 'react';
import { useAuth } from '@/hooks/useAuth';
import api from '@/lib/api';
import { CenterOnboardingGate } from '@/components/CenterOnboardingGate';
import { ComplaintsPanel } from '@/components/panels/ComplaintsPanel';
import { ManagerHiringPanel } from '@/components/panels/hr/ManagerHiringPanel';

// Each role only downloads its own dashboard (the whole app used to ship as one 5.5 MB bundle).
const ModernCEODashboard = lazy(() => import('./ModernCEODashboard').then(module => ({ default: module.ModernCEODashboard })));
const ModernFinanceDashboard = lazy(() => import('./ModernFinanceDashboard').then(module => ({ default: module.ModernFinanceDashboard })));
const ModernOpsDashboard = lazy(() => import('./ModernOpsDashboard').then(module => ({ default: module.ModernOpsDashboard })));
const ModernHRDashboard = lazy(() => import('./ModernHRDashboard').then(module => ({ default: module.ModernHRDashboard })));
const ModernSalesDashboard = lazy(() => import('./ModernSalesDashboard').then(module => ({ default: module.ModernSalesDashboard })));
const ModernSuperadminDashboard = lazy(() => import('./ModernSuperadminDashboard').then(module => ({ default: module.ModernSuperadminDashboard })));
const ModernOrgAdminDashboard = lazy(() => import('./ModernOrgAdminDashboard').then(module => ({ default: module.ModernOrgAdminDashboard })));
const ModernStudyCenterDashboard = lazy(() => import('./ModernStudyCenterDashboard').then(module => ({ default: module.ModernStudyCenterDashboard })));
const ModernEmployeeDashboard = lazy(() => import('./ModernEmployeeDashboard').then(module => ({ default: module.ModernEmployeeDashboard })));
const ModernStaffPortal = lazy(() => import('./ModernStaffPortal').then(module => ({ default: module.ModernStaffPortal })));
const ModernBranchManagerDashboard = lazy(() => import('./ModernBranchManagerDashboard').then(module => ({ default: module.ModernBranchManagerDashboard })));
const ModernStudentDashboard = lazy(() => import('./ModernStudentDashboard').then(module => ({ default: module.ModernStudentDashboard })));
const AcademicAdminPanel = lazy(() => import('./AcademicAdminPanel').then(module => ({ default: module.AcademicAdminPanel })));
const AcademicOverviewPanel = lazy(() => import('@/components/panels/AcademicOverviewPanel').then(module => ({ default: module.AcademicOverviewPanel })));
const AssignExaminationAdminPanel = lazy(() => import('@/components/panels/AssignExaminationAdminPanel').then(module => ({ default: module.AssignExaminationAdminPanel })));
const ExamPortalAccessPanel = lazy(() => import('@/components/panels/ExamPortalAccessPanel').then(module => ({ default: module.ExamPortalAccessPanel })));
const AcademicStudentsPanel = lazy(() => import('@/components/panels/AcademicStudentsPanel').then(module => ({ default: module.AcademicStudentsPanel })));
const MyTeamPanel = lazy(() => import('@/components/panels/MyTeamPanel').then(module => ({ default: module.MyTeamPanel })));
const ModernUniversityDashboard = lazy(() => import('./ModernUniversityDashboard').then(module => ({ default: module.ModernUniversityDashboard })));

interface DashboardProps {
  onNavigateToTable?: (table: string) => void;
  useDepartmentDashboard?: boolean;
  initialTab?: string;
}

export function Dashboard({ useDepartmentDashboard, initialTab, onNavigateToTable }: DashboardProps) {
  const { user } = useAuth();
  const getInitialDeptType = (u: any) => {
    if (!u) return null;
    const dept = u.department || u.departmentId;
    if (dept && typeof dept === 'object' && dept.type) return dept.type;
    const subDept = u.subDepartment || u.subDepartmentId;
    if (subDept && typeof subDept === 'object') {
      if (subDept.parentDeptId?.type) return subDept.parentDeptId.type;
      if (subDept.parentDept?.type) return subDept.parentDept.type;
      if (subDept.type) return subDept.type;
    }
    return null;
  };

  const initialDeptType = getInitialDeptType(user);
  const [departmentType, setDepartmentType] = useState<string | null>(() => initialDeptType);
  const isBranchManager = Boolean((user as any)?.branchId);
  const [deptLoading, setDeptLoading] = useState(Boolean(useDepartmentDashboard) && !isBranchManager && !initialDeptType);

  const subDeptId = (user as any)?.subDepartmentId;
  const hasSubDept = Boolean(subDeptId);

  // fetchDepartmentType defined before useEffect so it can be in deps safely
  const fetchDepartmentType = async () => {
    try {
      // Try direct department object or departmentId first
      const dept = (user as any)?.department || (user as any)?.departmentId;
      if (dept) {
        if (typeof dept === 'object' && dept !== null) {
          const populated = dept;
          if (populated.type) { setDepartmentType(populated.type); return; }
          const deptId = populated.id?.toString();
          if (deptId) {
            const res = await api.get(`/departments/${deptId}`);
            setDepartmentType(res.data.data?.type || null);
            return;
          }
        } else {
          const deptId = dept.toString();
          if (deptId) {
            const res = await api.get(`/departments/${deptId}`);
            setDepartmentType(res.data.data?.type || null);
            return;
          }
        }
      }
      // Fall back to sub-department's parentDeptId
      if (hasSubDept) {
        const subDept = typeof subDeptId === 'object' ? subDeptId : null;
        const parentDeptId = (subDept as any)?.parentDeptId;
        if (parentDeptId) {
          if (typeof parentDeptId === 'object' && parentDeptId.type) {
            setDepartmentType(parentDeptId.type);
            return;
          }
          const pid = typeof parentDeptId === 'object' ? parentDeptId.id?.toString() : parentDeptId?.toString();
          if (pid) {
            const res = await api.get(`/departments/${pid}`);
            setDepartmentType(res.data.data?.type || null);
            return;
          }
        }
        // If sub-dept has no parentDeptId info, fetch from /sub-departments/my
        try {
          const res = await api.get('/sub-departments/my');
          const parentType = res.data.data?.subDepartment?.parentDeptId?.type;
          if (parentType) { setDepartmentType(parentType); return; }
        } catch (_ignored) { /* intentionally silent */ }
      }
    } catch (error) {
      setDepartmentType(null);
    }
  };

  useEffect(() => {
    if (useDepartmentDashboard && (user?.departmentId || hasSubDept)) {
      setDeptLoading(true);
      fetchDepartmentType().finally(() => setDeptLoading(false));
    } else if (useDepartmentDashboard) {
      setDeptLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useDepartmentDashboard, user?.departmentId, hasSubDept]);

  if (initialTab === 'complaints') {
    return user?.role === 'superadmin' ? <SuperadminComplaintsPanel /> : <ComplaintsPanel />;
  }

  if (initialTab === 'academic-overview' && user?.role === 'academic_admin') {
    return <AcademicOverviewPanel onNavigate={tab => onNavigateToTable?.(tab)} />;
  }

  if ((initialTab === 'academic-settings' && user?.role === 'academic_admin')
    || (initialTab === 'exam-portal-users' && ['academic_admin', 'org_admin', 'superadmin'].includes(user?.role || ''))) {
    return <AssignExaminationAdminPanel />;
  }

  // Any user who may sign in to the Exam Portal (admins, or staff an admin gave a portal role)
  if (initialTab === 'exam-portal-access') {
    return <ExamPortalAccessPanel />;
  }

  if (initialTab === 'academic-students' && user?.role === 'academic_admin') {
    return <AcademicStudentsPanel />;
  }

  if (initialTab === 'my_team' && user?.role === 'academic_admin') {
    return <MyTeamPanel departmentType="academic" title="Academic Team" />;
  }

  // Admin panels without their own Hiring Requests tab
  if (initialTab === 'manager_hiring' && ['academic_admin', 'university_admin'].includes(user?.role || '')) {
    return <ManagerHiringPanel />;
  }

  // Branch managers always get the branch dashboard — skip all other routing
  if (isBranchManager) {
    return <ModernBranchManagerDashboard initialTab={initialTab} onNavigate={onNavigateToTable} />;
  }

  // While fetching department type, don't render anything yet to avoid flash
  if (useDepartmentDashboard && deptLoading) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  // Route employees to department-specific dashboards
  if (useDepartmentDashboard) {
    const isSubDeptManager = hasSubDept;

    // If we have a department type, route accordingly
    if (departmentType) {
      // Regular employees (not sub-dept managers) always get the employee dashboard
      // Exception: Sales, Operations, HR, and Finance employees get their respective dashboards
      if (!isSubDeptManager && !['sales', 'operations', 'hr', 'finance', 'academic'].includes(departmentType)) {
        return <ModernEmployeeDashboard initialTab={initialTab} onNavigate={onNavigateToTable} />;
      }
      // Sub-dept managers get the department admin dashboard
      switch (departmentType) {
        case 'academic':
          return <AcademicAdminPanel initialTab={initialTab} onNavigate={onNavigateToTable} />;
        case 'hr':
          return <ModernHRDashboard initialTab={initialTab} onNavigate={onNavigateToTable} />;
        case 'finance':
          return <ModernFinanceDashboard initialTab={initialTab} onNavigate={onNavigateToTable} />;
        case 'operations':
          return <ModernOpsDashboard initialTab={initialTab} onNavigate={onNavigateToTable} />;
        case 'sales':
          return <ModernSalesDashboard initialTab={initialTab} onNavigate={onNavigateToTable} isSubDeptManager={isSubDeptManager} />;
        default:
          return <ModernEmployeeDashboard initialTab={initialTab} onNavigate={onNavigateToTable} />;
      }
    }

    // No department type found — sub-dept manager with unknown parent dept type
    // Show employee dashboard (it has a My Sub-Dept tab for sub-dept managers)
    return <ModernEmployeeDashboard initialTab={initialTab} onNavigate={onNavigateToTable} />;
  }

  if (user?.role === 'superadmin') {
    return <ModernSuperadminDashboard initialTab={initialTab} onNavigate={onNavigateToTable} />;
  }

  if (user?.role === 'ceo') {
    return <ModernCEODashboard initialTab={initialTab} onNavigate={onNavigateToTable} />;
  }

  if (user?.role === 'org_admin') {
    return <ModernOrgAdminDashboard initialTab={initialTab} onNavigate={onNavigateToTable} />;
  }

  if (user?.role === 'university_admin') {
    return <ModernUniversityDashboard initialTab={initialTab} onNavigate={onNavigateToTable} />;
  }

  if (user?.role === 'finance_admin') {
    return <ModernFinanceDashboard initialTab={initialTab} onNavigate={onNavigateToTable} />;
  }

  if (['ops_admin', 'ops_sub_admin'].includes(user?.role || '')) {
    return <ModernOpsDashboard initialTab={initialTab} onNavigate={onNavigateToTable} />;
  }

  if (user?.role === 'hr_admin') {
    return <ModernHRDashboard initialTab={initialTab} onNavigate={onNavigateToTable} />;
  }

  if (user?.role === 'sales_admin') {
    return <ModernSalesDashboard initialTab={initialTab} onNavigate={onNavigateToTable} />;
  }

  if (user?.role === 'center_admin') {
    return (
      <CenterOnboardingGate>
        <ModernStudyCenterDashboard initialTab={initialTab} onNavigate={onNavigateToTable} />
      </CenterOnboardingGate>
    );
  }

  if (user?.role === 'academic_admin') {
    return <AcademicAdminPanel initialTab={initialTab} onNavigate={onNavigateToTable} />;
  }

  if ((user as any)?.role === 'student') {
    return <ModernStudentDashboard initialTab={initialTab} onNavigate={onNavigateToTable} />;
  }

  if (user?.role === 'employee' || user?.role === 'staff') {
    return <ModernEmployeeDashboard initialTab={initialTab} onNavigate={onNavigateToTable} />;
  }

  // Fallback for other staff/admin roles
  return <ModernStaffPortal />;
}
