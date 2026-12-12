import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { AdminMsgProvider } from './context/AdminMsgContext.jsx'
import { ClientMsgProvider } from './context/ClientMsgContext.jsx'
import { DemoTourProvider } from './context/DemoTourContext.jsx'
import ErrorBoundary from './components/common/ErrorBoundary.jsx'
import OfflineBanner from './components/common/OfflineBanner.jsx'

const HomePage = lazy(() => import('./components/HomePage'))

// Client
const Login = lazy(() => import('./components/client/Login'))
const ClientDashboard = lazy(() => import('./components/client/ClientDashboard'))
const ClientProfile = lazy(() => import('./components/client/ClientProfile'))
const ProjectView = lazy(() => import('./components/common/ProjectView'))
const Update = lazy(() => import('./components/client/Update'))
const Report = lazy(() => import('./components/client/Report'))
const Ticket = lazy(() => import('./components/client/Ticket'))
const Gallery = lazy(() => import('./components/client/Gallery'))
const ClientApproval = lazy(() => import('./components/client/ClientApproval'))
const ClientPayments = lazy(() => import('./components/client/ClientPayments'))
const Chatbot = lazy(() => import('./components/client/Chatbot'))
const ClientChat = lazy(() => import('./components/client/ClientChat'))
const ClientQuotations = lazy(() => import('./components/client/ClientQuotations'))

// Admin
const AdminLogin = lazy(() => import('./components/admin/AdminLogin'))
const AdminDashboard = lazy(() => import('./components/admin/AdminDashboard'))
const AdminProfile = lazy(() => import('./components/admin/AdminProfile'))
const AdminUpdate = lazy(() => import('./components/admin/AdminUpdate'))
const Task = lazy(() => import('./components/admin/Task'))
const AdminChat = lazy(() => import('./components/admin/AdminChat'))
const AdminClient = lazy(() => import('./components/admin/AdminClient'))
const AdminProject = lazy(() => import('./components/admin/AdminProject'))
const AdminNotes = lazy(() => import('./components/admin/AdminNotes'))
const AdminTemplates = lazy(() => import('./components/admin/AdminTemplates'))
const AdminMaterial = lazy(() => import('./components/admin/AdminMaterial'))
const AdminWorker = lazy(() => import('./components/admin/AdminWorker'))
const AdminApproval = lazy(() => import('./components/admin/AdminApproval'))
const AdminPayment = lazy(() => import('./components/admin/AdminPayment'))
const AdminAR = lazy(() => import('./components/admin/AdminAR'))
const AdminTickets = lazy(() => import('./components/admin/AdminTickets'))
const AdminReport = lazy(() => import('./components/admin/AdminReport'))
const AdminQuotations = lazy(() => import('./components/admin/AdminQuotations'))
const AdminTeam = lazy(() => import('./components/admin/AdminTeam'))
const AdminAIAspiration = lazy(() => import('./components/admin/AdminAIAspiration'))
const AdminBudget = lazy(() => import('./components/admin/AdminBudget'))
const AdminPurchases = lazy(() => import('./components/admin/AdminPurchases'))

// Worker
const WorkerLogin = lazy(() => import('./worker/WorkerLogin'))
const WorkerDashboard = lazy(() => import('./worker/WorkerDashboard'))
const WorkerProfile = lazy(() => import('./worker/WorkerProfile'))

// Pages are code-split: heavy libraries (3D/AR viewer, PDF renderer, charts) only
// download when a screen that needs them is opened.
const PageLoader = () => (
  <div className='w-screen h-screen relative flex items-center justify-center'>
    <img className='absolute inset-0 w-full h-full object-cover -z-10' src='images/background.png' alt='' />
    <i className='ri-loader-4-line animate-spin text-4xl text-white'></i>
  </div>
)

const App = () => {
  return (
    <AdminMsgProvider>
      <ClientMsgProvider>
        <DemoTourProvider>
        <div className='w-screen max-h-[100vh]'>
          <OfflineBanner />
          <ErrorBoundary>
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path='/' element={<HomePage />} />

                {/* Client */}
                <Route path='/user/login' element={<Login />} />
                <Route path='/user/profile' element={<ClientDashboard />} />
                <Route path='/user/account' element={<ClientProfile />} />
                <Route path='/user/projectview' element={<ProjectView />} />
                <Route path='/user/update' element={<Update />} />
                <Route path='/user/report' element={<Report />} />
                <Route path='/user/ticket' element={<Ticket />} />
                <Route path='/user/gallery' element={<Gallery />} />
                <Route path='/user/approval' element={<ClientApproval />} />
                <Route path='/user/payments' element={<ClientPayments />} />
                <Route path='/user/quotations' element={<ClientQuotations />} />
                <Route path='/user/chat' element={<Chatbot />} />
                <Route path='/user/support' element={<ClientChat />} />

                {/* Admin */}
                <Route path='/admin/login' element={<AdminLogin />} />
                <Route path='/admin/profile' element={<AdminDashboard />} />
                <Route path='/admin/account' element={<AdminProfile />} />
                <Route path='/admin/updates' element={<AdminUpdate />} />
                <Route path='/admin/task' element={<Task />} />
                <Route path='/admin/chat' element={<AdminChat />} />
                <Route path='/admin/client' element={<AdminClient />} />
                <Route path='/admin/project' element={<AdminProject />} />
                <Route path='/admin/notes' element={<AdminNotes />} />
                <Route path='/admin/templates' element={<AdminTemplates />} />
                <Route path='/admin/material' element={<AdminMaterial />} />
                <Route path='/admin/worker' element={<AdminWorker />} />
                <Route path='/admin/approval' element={<AdminApproval />} />
                <Route path='/admin/payments' element={<AdminPayment />} />
                <Route path='/admin/ar' element={<AdminAR />} />
                <Route path='/admin/tickets' element={<AdminTickets />} />
                <Route path='/admin/report' element={<AdminReport />} />
                <Route path='/admin/quotations' element={<AdminQuotations />} />
                <Route path='/admin/team' element={<AdminTeam />} />
                <Route path='/admin/ai-aspiration' element={<AdminAIAspiration />} />
                <Route path='/admin/budget' element={<AdminBudget />} />
                <Route path='/admin/purchases' element={<AdminPurchases />} />

                {/* Worker */}
                <Route path='/worker/login' element={<WorkerLogin />} />
                <Route path='/worker/profile' element={<WorkerDashboard />} />
                <Route path='/worker/account' element={<WorkerProfile />} />

                <Route path='*' element={<Navigate to='/' replace />} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </div>
        </DemoTourProvider>
      </ClientMsgProvider>
    </AdminMsgProvider>
  )
}

export default App
