import { useEffect, useMemo, useState } from 'react'
import {
  Armchair,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  Clock3,
  LayoutDashboard,
  LogOut,
  MonitorCog,
  Search,
  ShieldCheck,
  TicketCheck,
  UserRound,
  UsersRound,
  Wrench,
  X,
} from 'lucide-react'
import './App.css'

const slots = [
  { id: '08:00', label: '08:00 AM – 10:00 AM', short: '08:00 AM' },
  { id: '10:00', label: '10:00 AM – 12:00 PM', short: '10:00 AM' },
  { id: '12:00', label: '12:00 PM – 02:00 PM', short: '12:00 PM' },
  { id: '14:00', label: '02:00 PM – 04:00 PM', short: '02:00 PM' },
  { id: '16:00', label: '04:00 PM – 06:00 PM', short: '04:00 PM' },
]

const MAX_ADDITIONAL_SEATS = 5
const API_URL = import.meta.env.VITE_API_URL || `${import.meta.env.BASE_URL}api/index.php`

async function apiRequest(action, { method = 'GET', body } = {}) {
  const response = await fetch(`${API_URL}?action=${encodeURIComponent(action)}`, {
    method,
    credentials: 'include',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  let payload
  try {
    payload = await response.json()
  } catch {
    throw new Error('The XAMPP API returned an invalid response. Check that Apache is running.')
  }
  if (!response.ok) throw new Error(payload.error || 'The request could not be completed.')
  return payload
}

function formatDate(date) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
  }).format(date)
}

function dateInputValue(date) {
  const offset = date.getTimezoneOffset()
  return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 10)
}

function App() {
  const [screen, setScreen] = useState('login')
  const [role, setRole] = useState('student')
  const [activeNav, setActiveNav] = useState('dashboard')
  const [selectedLab, setSelectedLab] = useState('lab-a')
  const [selectedSlot, setSelectedSlot] = useState(slots[1].id)
  const [selectedDate, setSelectedDate] = useState(dateInputValue(new Date()))
  const [selectedSeat, setSelectedSeat] = useState('')
  const [login, setLogin] = useState({ id: '', password: '' })
  const [studentName, setStudentName] = useState('')
  const [studentEmail, setStudentEmail] = useState('')
  const [loginError, setLoginError] = useState('')
  const [registering, setRegistering] = useState(false)
  const [profile, setProfile] = useState(null)
  const [loadingApp, setLoadingApp] = useState(false)
  const [toast, setToast] = useState('')
  const [labs, setLabs] = useState([])
  const [seats, setSeats] = useState([])
  const [students, setStudents] = useState([])
  const [bookings, setBookings] = useState([])
  const [occupied, setOccupied] = useState([])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 3000)
    return () => clearTimeout(timer)
  }, [toast])

  const availableSeats = useMemo(() => {
    const occupiedCodes = new Set(occupied
      .filter((booking) => booking.labId === selectedLab
        && booking.date === selectedDate
        && booking.slotId === selectedSlot)
      .map((booking) => booking.seat))
    return seats
      .filter((seat) => seat.labId === selectedLab && seat.isWorking && !occupiedCodes.has(seat.code))
      .map((seat) => seat.code)
  }, [occupied, seats, selectedLab, selectedDate, selectedSlot])

  useEffect(() => {
    if (screen === 'login') return undefined
    let active = true
    const updateData = (data) => {
      if (!active) return
      setProfile(data.user)
      setLabs(data.labs)
      setSeats(data.seats)
      setBookings(data.bookings)
      setStudents(data.students)
      setOccupied(data.occupied)
    }
    const loadData = () => apiRequest('bootstrap').then(updateData)
    setLoadingApp(true)
    loadData()
      .catch((error) => {
        if (!active) return
        setScreen('login')
        setLoginError(error.message)
      })
      .finally(() => {
        if (active) setLoadingApp(false)
      })
    const refreshTimer = window.setInterval(() => {
      loadData().catch((error) => {
        if (active) setToast(error.message)
      })
    }, 15000)
    return () => {
      active = false
      window.clearInterval(refreshTimer)
    }
  }, [screen])

  const handleLogin = async (event) => {
    event.preventDefault()
    if (!login.id.trim() || !login.password.trim()) {
      setLoginError('Please enter your college ID and password.')
      return
    }
    if (registering && (!studentName.trim() || !studentEmail.trim())) {
      setLoginError('Enter your full name and email address.')
      return
    }
    setLoginError('')
    try {
      const response = await apiRequest(registering ? 'register' : 'login', {
        method: 'POST',
        body: registering
          ? {
            collegeId: login.id.trim(),
            name: studentName.trim(),
            email: studentEmail.trim(),
            password: login.password,
          }
          : { collegeId: login.id.trim(), password: login.password, role },
      })
      setProfile(response.user)
      setScreen(response.user.role)
      setActiveNav('dashboard')
    } catch (error) {
      setLoginError(error.message)
    }
  }

  const chooseSeat = (seat) => {
    setSelectedSeat(seat)
  }

  const refreshData = async () => {
    const data = await apiRequest('bootstrap')
    setLabs(data.labs)
    setSeats(data.seats)
    setBookings(data.bookings)
    setStudents(data.students)
    setOccupied(data.occupied)
  }

  const addAdditionalSeat = async () => {
    try {
      const result = await apiRequest('add-seat', {
        method: 'POST',
        body: { labId: selectedLab },
      })
      await refreshData()
      setToast(`Standby PC ${result.code} added to ${labs.find((lab) => lab.id === selectedLab)?.name || 'the lab'}.`)
    } catch (error) {
      setToast(error.message)
    }
  }

  const createBooking = async () => {
    if (!selectedSeat) {
      setToast('Please select an available seat.')
      return
    }
    try {
      await apiRequest('book', {
        method: 'POST',
        body: { labId: selectedLab, seat: selectedSeat, date: selectedDate, slotId: selectedSlot },
      })
      await refreshData()
      setToast(`Seat ${selectedSeat} booked successfully`)
      setSelectedSeat('')
    } catch (error) {
      setToast(error.message)
      if (error.message.includes('already been booked') || error.message.includes('unavailable')) {
        setSelectedSeat('')
        try {
          await refreshData()
        } catch (refreshError) {
          setToast(refreshError.message)
        }
      }
    }
  }

  const cancelBooking = async (bookingId) => {
    try {
      await apiRequest('cancel', { method: 'POST', body: { bookingId } })
      await refreshData()
      setToast('Booking cancelled. The seat is available again.')
    } catch (error) {
      setToast(error.message)
    }
  }

  const toggleSeatStatus = async (seat) => {
    try {
      const result = await apiRequest('seat-status', {
        method: 'POST',
        body: { seatId: seat.id, isWorking: !seat.isWorking },
      })
      await refreshData()
      if (seat.isWorking) {
        const movedMessage = `${result.reassigned} booking${result.reassigned === 1 ? '' : 's'} moved to standby PCs.`
        const remainingMessage = result.unassigned
          ? ` ${result.unassigned} booking${result.unassigned === 1 ? '' : 's'} could not be moved because no standby PC is available.`
          : ''
        setToast(`Marked ${seat.code} out of service. ${movedMessage}${remainingMessage}`)
      } else {
        setToast(`Marked ${seat.code} as working.`)
      }
    } catch (error) {
      setToast(error.message)
    }
  }

  const logout = async () => {
    try {
      await apiRequest('logout', { method: 'POST', body: {} })
    } catch (error) {
      setToast(error.message)
      return
    }
    setScreen('login')
    setLogin({ id: '', password: '' })
    setProfile(null)
    setBookings([])
    setSeats([])
    setStudents([])
    setOccupied([])
    setActiveNav('dashboard')
  }

  if (screen === 'login') {
    return (
      <main className="login-page">
        <section className="login-brand">
          <div className="brand-mark"><MonitorCog size={28} /></div>
          <div>
            <p className="eyebrow">Campusu</p>
            <h1>Computer Lab</h1>
            <p className="brand-subtitle">Seat booking system</p>
          </div>
        </section>

        <section className="login-card">
          <div className="login-card-header">
            <div className="avatar-badge"><UserRound size={24} /></div>
            <div>
              <h2>{registering ? 'Create student account' : 'Welcome back'}</h2>
              <p>{registering ? 'Register with your college ID' : 'Sign in to manage your lab bookings'}</p>
            </div>
          </div>

          <div className="role-switch" role="tablist">
            <button
              className={role === 'student' ? 'active' : ''}
              onClick={() => { setRole('student'); setRegistering(false) }}
              type="button"
            >
              Student
            </button>
            <button
              className={role === 'admin' ? 'active' : ''}
              onClick={() => { setRole('admin'); setRegistering(false) }}
              type="button"
            >
              Administrator
            </button>
          </div>

          <form onSubmit={handleLogin}>
            {registering && (
              <>
                <label>
                  <span>Full name</span>
                  <div className="input-wrap">
                    <UserRound size={18} />
                    <input
                      value={studentName}
                      onChange={(event) => setStudentName(event.target.value)}
                      placeholder="Enter your full name"
                      autoComplete="name"
                    />
                  </div>
                </label>
                <label>
                  <span>Email address</span>
                  <div className="input-wrap">
                    <ShieldCheck size={18} />
                    <input
                      type="email"
                      value={studentEmail}
                      onChange={(event) => setStudentEmail(event.target.value)}
                      placeholder="you@college.edu"
                      autoComplete="email"
                    />
                  </div>
                </label>
              </>
            )}
            <label>
              <span>{role === 'admin' ? 'Admin username' : registering ? 'Student ID' : 'College ID'}</span>
              <div className="input-wrap">
                <UserRound size={18} />
                <input
                  value={login.id}
                  onChange={(event) => setLogin({ ...login, id: event.target.value })}
                  placeholder={role === 'student' ? 'e.g. 02FE24BCS046' : 'e.g. admin'}
                  autoComplete="username"
                />
              </div>
            </label>
            <label>
              <span>Password</span>
              <div className="input-wrap">
                <ShieldCheck size={18} />
                <input
                  value={login.password}
                  onChange={(event) => setLogin({ ...login, password: event.target.value })}
                  placeholder={registering ? 'At least 8 characters' : 'Enter your password'}
                  type="password"
                  autoComplete="current-password"
                />
              </div>
            </label>
            {loginError && <p className="form-error">{loginError}</p>}
            <button className="primary-login" type="submit">
              {registering ? 'Create account' : 'Sign in'}
              <ChevronRight size={18} />
            </button>
          </form>
          {role === 'student' && (
            <button className="account-toggle" type="button" onClick={() => { setRegistering(!registering); setLoginError('') }}>
              {registering ? 'Already registered? Sign in' : 'New student? Create an account'}
            </button>
          )}
          <p className="secure-note"><ShieldCheck size={15} /> Secure college authentication</p>
        </section>
      </main>
    )
  }

  const isAdmin = screen === 'admin'

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="side-brand">
          <div className="brand-mark small"><MonitorCog size={21} /></div>
          <span>Campusu</span>
        </div>
        <nav>
          <button
            className={activeNav === 'dashboard' ? 'active' : ''}
            onClick={() => setActiveNav('dashboard')}
          >
            <LayoutDashboard size={19} />
            <span>{isAdmin ? 'Overview' : 'Dashboard'}</span>
          </button>
          {!isAdmin && (
            <>
              <button
                className={activeNav === 'book' ? 'active' : ''}
                onClick={() => setActiveNav('book')}
              >
                <CalendarDays size={19} />
                <span>Book a seat</span>
              </button>
              <button
                className={activeNav === 'bookings' ? 'active' : ''}
                onClick={() => setActiveNav('bookings')}
              >
                <TicketCheck size={19} />
                <span>My bookings</span>
              </button>
            </>
          )}
          {isAdmin && (
            <>
              <button
                className={activeNav === 'labs' ? 'active' : ''}
                onClick={() => setActiveNav('labs')}
              >
                <Armchair size={19} />
                <span>Labs & seats</span>
              </button>
              <button
                className={activeNav === 'students' ? 'active' : ''}
                onClick={() => setActiveNav('students')}
              >
                <UsersRound size={19} />
                <span>Students</span>
              </button>
            </>
          )}
        </nav>
        <button className="logout" onClick={logout}>
          <LogOut size={18} />
          <span>Sign out</span>
        </button>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <button className="mobile-brand" onClick={() => setActiveNav('dashboard')}>
            <div className="brand-mark tiny"><MonitorCog size={17} /></div>
            <strong>Campusu</strong>
          </button>
          <div className="topbar-actions">
            <div className="profile">
              <div className="profile-avatar">{isAdmin ? 'AD' : (profile?.name || 'ST').slice(0, 2).toUpperCase()}</div>
              <div>
                <strong>{profile?.name || (isAdmin ? 'Lab Administrator' : 'Student')}</strong>
                <span>{profile?.collegeId || (isAdmin ? 'Administrator' : '')}</span>
              </div>
            </div>
          </div>
        </header>

        {loadingApp ? (
          <div className="loading-state">Loading your lab data…</div>
        ) : isAdmin ? (
          <AdminView
            activeNav={activeNav}
            labs={labs}
            selectedLab={selectedLab}
            setSelectedLab={setSelectedLab}
            seats={seats}
            students={students}
            toggleSeatStatus={toggleSeatStatus}
            addAdditionalSeat={addAdditionalSeat}
            bookings={bookings}
          />
        ) : (
          <StudentView
            activeNav={activeNav}
            setActiveNav={setActiveNav}
            labs={labs}
            slots={slots}
            selectedLab={selectedLab}
            setSelectedLab={setSelectedLab}
            selectedSlot={selectedSlot}
            setSelectedSlot={setSelectedSlot}
            selectedDate={selectedDate}
            setSelectedDate={setSelectedDate}
            selectedSeat={selectedSeat}
            chooseSeat={chooseSeat}
            availableSeats={availableSeats}
            seats={seats}
            bookings={bookings}
            createBooking={createBooking}
            cancelBooking={cancelBooking}
            user={profile}
          />
        )}
      </main>

      {toast && (
        <div className="toast">
          <CircleCheck size={18} />
          {toast}
          <button onClick={() => setToast('')}><X size={15} /></button>
        </div>
      )}
    </div>
  )
}

function StudentView(props) {
  if (props.activeNav === 'bookings') {
    const activeBookings = props.bookings.filter((booking) => booking.status === 'Confirmed')
    return (
      <div className="page">
        <PageHeading title="My bookings" subtitle="View and manage your lab reservations" />
        <section className="content-card bookings-card">
          {activeBookings.length ? activeBookings.map((booking) => (
            <BookingRow key={booking.id} booking={booking} cancelBooking={props.cancelBooking} />
          )) : (
            <EmptyState
              title="No active bookings"
              text="You do not have any upcoming lab reservations."
              action="Book a seat"
              onAction={() => props.setActiveNav('book')}
            />
          )}
        </section>
      </div>
    )
  }

  if (props.activeNav === 'dashboard') {
    const activeBookings = props.bookings.filter((booking) => booking.status === 'Confirmed')
    const nextBooking = activeBookings[0]
    return (
      <div className="page">
        <PageHeading title={`Good morning, ${props.user?.name || 'Student'}`} subtitle="Here is your lab booking overview" />
        <div className="stats-grid">
          <StatCard icon={<TicketCheck />} label="Active bookings" value={activeBookings.length} tone="green" />
          <StatCard icon={<Armchair />} label="Available seats" value={props.availableSeats.length} tone="blue" />
          <StatCard icon={<Clock3 />} label="Next slot" value={nextBooking ? nextBooking.slot.split(' – ')[0] : 'None'} tone="purple" />
        </div>
        <div className="dashboard-grid">
          <section className="content-card next-card">
            <div className="card-heading">
              <div>
                <h3>Upcoming booking</h3>
                <p>Your next reserved lab session</p>
              </div>
            </div>
            {nextBooking ? (
              <div className="next-booking">
                <div className="seat-icon"><Armchair size={26} /></div>
                <div>
                  <strong>{nextBooking.lab}</strong>
                  <span>Seat {nextBooking.seat}</span>
                  <p>{formatDate(new Date(`${nextBooking.date}T12:00:00`))} · {nextBooking.slot}</p>
                </div>
                <span className="status confirmed">Confirmed</span>
              </div>
            ) : (
              <EmptyState title="No upcoming session" text="Choose a lab and reserve your seat." action="Book now" onAction={() => props.setActiveNav('book')} />
            )}
          </section>
          <section className="content-card quick-card">
            <div className="card-heading">
              <div><h3>Quick booking</h3><p>Find the next available seat</p></div>
            </div>
            <button className="quick-action" onClick={() => props.setActiveNav('book')}>
              <div className="quick-icon"><Search size={20} /></div>
              <div><strong>Search availability</strong><span>Lab, date and time</span></div>
              <ChevronRight size={18} />
            </button>
          </section>
        </div>
      </div>
    )
  }

  return (
    <div className="page">
      <PageHeading title="Book a seat" subtitle="Choose a lab, date and time slot" />
      <div className="booking-layout">
        <section className="content-card search-card">
          <div className="card-heading">
            <div><h3>Search availability</h3><p>Only working seats are shown</p></div>
            <Search size={20} />
          </div>
          <div className="search-fields">
            <label>
              <span>Computer lab</span>
              <div className="select-wrap">
                <select value={props.selectedLab} onChange={(event) => { props.setSelectedLab(event.target.value); props.chooseSeat('') }}>
                  {props.labs.map((lab) => <option key={lab.id} value={lab.id}>{lab.name}</option>)}
                </select>
                <ChevronDown size={16} />
              </div>
            </label>
            <label>
              <span>Date</span>
              <input
                type="date"
                min={dateInputValue(new Date())}
                value={props.selectedDate}
                onChange={(event) => { props.setSelectedDate(event.target.value); props.chooseSeat('') }}
              />
            </label>
            <label className="slot-field">
              <span>Time slot</span>
              <div className="slot-options">
                {props.slots.map((slot) => (
                  <button
                    type="button"
                    key={slot.id}
                    className={props.selectedSlot === slot.id ? 'active' : ''}
                    onClick={() => { props.setSelectedSlot(slot.id); props.chooseSeat('') }}
                  >
                    {slot.short}
                  </button>
                ))}
              </div>
            </label>
          </div>
          <div className="seat-section">
            <div className="seat-heading">
              <div>
                <h4>Available seats</h4>
                <p>{props.availableSeats.length} seats available</p>
              </div>
              <div className="legend">
                <span><i className="available" />Available</span>
                <span><i className="selected" />Selected</span>
                <span><i className="busy" />Unavailable</span>
              </div>
            </div>
            <div className="seat-grid">
              {props.seats.filter((seat) => seat.labId === props.selectedLab).map((seat) => {
                const available = props.availableSeats.includes(seat.code)
                return (
                  <button
                    type="button"
                    key={seat.id}
                    disabled={!available}
                    className={`${available ? 'available' : 'busy'} ${props.selectedSeat === seat.code ? 'selected' : ''}`}
                    onClick={() => props.chooseSeat(seat.code)}
                  >
                    <Armchair size={18} />
                    <span>{seat.code}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </section>

        <aside className="content-card summary-card">
          <h3>Booking summary</h3>
          <div className="summary-details">
            <SummaryRow label="Lab" value={props.labs.find((lab) => lab.id === props.selectedLab)?.name} />
            <SummaryRow label="Date" value={props.selectedDate ? formatDate(new Date(`${props.selectedDate}T12:00:00`)) : '—'} />
            <SummaryRow label="Time" value={props.slots.find((slot) => slot.id === props.selectedSlot)?.label} />
            <SummaryRow label="Seat" value={props.selectedSeat || 'Not selected'} highlight />
          </div>
          <button className="confirm-button" disabled={!props.selectedSeat} onClick={props.createBooking}>
            Confirm booking
          </button>
        </aside>
      </div>
    </div>
  )
}

function AdminView({ activeNav, labs, selectedLab, setSelectedLab, seats, students, toggleSeatStatus, addAdditionalSeat, bookings }) {
  if (activeNav === 'students') {
    return (
      <div className="page">
        <PageHeading title="Students" subtitle="Registered students and booking activity" />
        <section className="content-card table-card">
          <table>
            <thead><tr><th>Student ID</th><th>Status</th><th>Bookings</th></tr></thead>
            <tbody>
              {students.length ? students.map((student) => (
                <tr key={student.collegeId}><td>{student.collegeId}</td><td><span className="status confirmed">Active</span></td><td>{student.bookings}</td></tr>
              )) : (
                <tr><td colSpan="3" className="table-empty">No registered students yet</td></tr>
              )}
            </tbody>
          </table>
        </section>
      </div>
    )
  }
  if (activeNav === 'dashboard') {
    return (
      <div className="page">
        <PageHeading title="Lab overview" subtitle="Live status and resource management" />
        <div className="stats-grid">
          <StatCard icon={<Armchair />} label="Total seats" value={seats.length} tone="blue" />
          <StatCard icon={<Wrench />} label="Out of service" value={seats.filter((seat) => !seat.isWorking).length} tone="orange" />
          <StatCard icon={<TicketCheck />} label="Active bookings" value={bookings.filter((b) => b.status === 'Confirmed').length} tone="green" />
        </div>
        <section className="content-card">
          <div className="card-heading"><div><h3>Computer labs</h3><p>Operational status by location</p></div></div>
          <div className="lab-list">
            {labs.map((lab) => (
              <button key={lab.id} onClick={() => setSelectedLab(lab.id)}>
                <div className="lab-icon"><MonitorCog size={20} /></div>
                <div><strong>{lab.name}</strong><span>{lab.location}</span></div>
                <span className={`status ${seats.some((seat) => seat.labId === lab.id && seat.isWorking) ? 'confirmed' : 'offline'}`}>
                  {seats.some((seat) => seat.labId === lab.id && seat.isWorking) ? 'Operational' : 'Unavailable'}
                </span>
                <ChevronRight size={18} />
              </button>
            ))}
          </div>
        </section>
      </div>
    )
  }
  const labSeats = seats.filter((seat) => seat.labId === selectedLab)
  const additionalSeats = seats.filter((seat) => seat.isAdditional)
  const outOfServiceSeats = labSeats.filter((seat) => !seat.isAdditional && !seat.isWorking).length
  const activeStandbyIds = new Set(
    labSeats
      .filter((seat) => seat.isAdditional && seat.isWorking)
      .slice(0, outOfServiceSeats)
      .map((seat) => seat.id),
  )
  return (
    <div className="page">
      <PageHeading title="Labs & seats" subtitle="Manage lab capacity and computer status" />
      <section className="content-card admin-seats-card">
        <div className="admin-lab-tabs">
          {labs.map((lab) => (
            <button key={lab.id} className={selectedLab === lab.id ? 'active' : ''} onClick={() => setSelectedLab(lab.id)}>
              {lab.name}
            </button>
          ))}
        </div>
        <div className="admin-seat-heading">
          <div>
            <h3>{labs.find((lab) => lab.id === selectedLab)?.name}</h3>
            <p>{labs.find((lab) => lab.id === selectedLab)?.location}</p>
          </div>
          <div className="admin-seat-actions">
            <span>{seats.filter((seat) => seat.labId === selectedLab && !seat.isWorking).length} marked unavailable</span>
            <button
              className="add-seat-button"
              type="button"
              onClick={addAdditionalSeat}
              disabled={additionalSeats.length >= MAX_ADDITIONAL_SEATS}
            >
              Add standby PC ({MAX_ADDITIONAL_SEATS - additionalSeats.length} left)
            </button>
          </div>
        </div>
        <div className="seat-grid admin-grid">
          {seats.filter((seat) => seat.labId === selectedLab).map((seat) => {
            const unavailable = !seat.isWorking
            return (
              <button
                key={seat.id}
                type="button"
                className={unavailable ? 'out' : 'admin-available'}
                onClick={() => toggleSeatStatus(seat)}
              >
                <Armchair size={19} />
                <span>{seat.code}</span>
                <small>
                  {unavailable
                    ? 'Out of service'
                    : seat.isAdditional
                      ? activeStandbyIds.has(seat.id) ? 'Standby · active' : 'Standby · hidden'
                      : 'Working'}
                </small>
              </button>
            )
          })}
        </div>
      </section>
    </div>
  )
}

function PageHeading({ title, subtitle }) {
  return (
    <div className="page-heading">
      <h1>{title}</h1>
      <p>{subtitle}</p>
    </div>
  )
}

function StatCard({ icon, label, value, tone }) {
  return (
    <section className="stat-card">
      <div className={`stat-icon ${tone}`}>{icon}</div>
      <div><span>{label}</span><strong>{value}</strong></div>
    </section>
  )
}

function SummaryRow({ label, value, highlight }) {
  return (
    <div className="summary-row">
      <span>{label}</span>
      <strong className={highlight ? 'highlight' : ''}>{value}</strong>
    </div>
  )
}

function BookingRow({ booking, cancelBooking }) {
  return (
    <article className="booking-row">
      <div className="booking-seat"><Armchair size={22} /><span>{booking.seat}</span></div>
      <div className="booking-info">
        <strong>{booking.lab}</strong>
        <p>{formatDate(new Date(`${booking.date}T12:00:00`))} · {booking.slot}</p>
        <span>Booking ID: {booking.id}</span>
      </div>
      <span className="status confirmed">Confirmed</span>
      <button className="cancel-button" onClick={() => cancelBooking(booking.id)}>Cancel</button>
    </article>
  )
}

function EmptyState({ title, text, action, onAction }) {
  return (
    <div className="empty-state">
      <div><CalendarDays size={26} /></div>
      <h3>{title}</h3>
      <p>{text}</p>
      {action && <button onClick={onAction}>{action}<ChevronRight size={16} /></button>}
    </div>
  )
}

export default App
