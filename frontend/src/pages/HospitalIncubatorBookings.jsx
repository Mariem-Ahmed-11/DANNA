import { useEffect, useState } from 'react'
import { apiRequest } from '../api'
import { useLocale } from '../i18n'
import '../App.css'

function formatDate(value, language, includeTime = false) {
  if (!value) return '—'
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value)
  if (Number.isNaN(date.getTime())) return '—'

  return new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : 'en-US', includeTime
    ? { dateStyle: 'medium', timeStyle: 'short' }
    : { dateStyle: 'medium' }).format(date)
}

function formatPrice(value, language) {
  return new Intl.NumberFormat(language === 'ar' ? 'ar-EG' : 'en-US', {
    style: 'currency',
    currency: 'EGP',
  }).format(Number(value))
}

function statusLabel(status, t) {
  if (status === 'pending') return t('Pending confirmation')
  return t(status.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()))
}

export default function HospitalIncubatorBookings() {
  const { language, t } = useLocale()
  const [bookings, setBookings] = useState([])
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function loadBookings() {
      try {
        const payload = await apiRequest('/api/hospital/incubator-bookings', {
          signal: controller.signal,
        })
        if (!Array.isArray(payload.data)) {
          throw new Error('The server returned an invalid booking request list.')
        }

        setBookings(payload.data)
        setError('')
      } catch (requestError) {
        if (requestError.name !== 'AbortError') {
          setError(requestError.message || 'Booking requests could not be loaded.')
        }
      } finally {
        if (!controller.signal.aborted) setIsLoading(false)
      }
    }

    loadBookings()
    return () => controller.abort()
  }, [reloadKey])

  function refresh() {
    setIsLoading(true)
    setError('')
    setReloadKey((current) => current + 1)
  }

  return (
    <main className="main-content" id="hospital-incubator-bookings-page">
      <header className="topbar">
        <div>
          <span className="breadcrumb">{t('Hospital workspace / Incubator bookings')}</span>
          <h1>{t('Incubator bookings')}</h1>
          <p>{t('Review customer requests to reserve an incubator at your hospital.')}</p>
        </div>
        <button type="button" className="secondary-button" onClick={refresh} disabled={isLoading}>
          {isLoading ? t('Loading…') : t('Refresh')}
        </button>
      </header>

      <section className="panel hospitals-directory staff-directory">
        <div className="directory-toolbar">
          <div>
            <h2>{t('Booking requests')}</h2>
            <p>
              {isLoading
                ? t('Loading booking requests…')
                : error
                  ? t('Bookings unavailable')
                  : t(bookings.length === 1 ? '{count} booking request' : '{count} booking requests', {
                    count: bookings.length,
                  })}
            </p>
          </div>
        </div>

        <div className="hospital-table-wrapper">
          <table className="hospital-table">
            <thead>
              <tr>
                <th scope="col">{t('Customer')}</th>
                <th scope="col">{t('Phone')}</th>
                <th scope="col">{t('Email')}</th>
                <th scope="col">{t('Incubator unit')}</th>
                <th scope="col">{t('Preferred date')}</th>
                <th scope="col">{t('Price')}</th>
                <th scope="col">{t('Status')}</th>
                <th scope="col">{t('Received')}</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan="8" className="no-hospitals">{t('Loading booking requests…')}</td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan="8" className="no-hospitals" role="alert">
                    <p>{t(error)}</p>
                    <button type="button" className="secondary-button" onClick={refresh}>
                      {t('Retry')}
                    </button>
                  </td>
                </tr>
              ) : bookings.length === 0 ? (
                <tr>
                  <td colSpan="8" className="no-hospitals">
                    <strong>{t('No booking requests yet')}</strong>
                    <span>{t('Customer requests for your incubator units will appear here.')}</span>
                  </td>
                </tr>
              ) : bookings.map((booking) => (
                <tr key={booking.id}>
                  <td data-label={t('Customer')}>
                    <strong>{booking.customer_name}</strong>
                    {booking.notes && <small>{t('Notes')}: {booking.notes}</small>}
                  </td>
                  <td data-label={t('Phone')}>
                    <a href={`tel:${booking.customer_phone}`}>{booking.customer_phone}</a>
                  </td>
                  <td data-label={t('Email')}>
                    {booking.customer_email
                      ? <a href={`mailto:${booking.customer_email}`}>{booking.customer_email}</a>
                      : '—'}
                  </td>
                  <td data-label={t('Incubator unit')}>{booking.incubator_unit_name}</td>
                  <td data-label={t('Preferred date')}>{formatDate(booking.preferred_date, language)}</td>
                  <td data-label={t('Price')}>{formatPrice(booking.unit_price, language)}</td>
                  <td data-label={t('Status')}>
                    <span className={`staff-status staff-status-${booking.status}`}>
                      {statusLabel(booking.status, t)}
                    </span>
                  </td>
                  <td data-label={t('Received')}>{formatDate(booking.created_at, language, true)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  )
}
