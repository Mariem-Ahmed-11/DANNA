import { useEffect, useMemo, useRef, useState } from 'react'
import { ApiError, apiRequest } from '../api'
import { useDialogA11y } from '../useDialogA11y'
import { useLocale } from '../i18n'
import Icon from '../components/Icon'
import '../App.css'

const emptyForm = {
  name: '',
  specialty: '',
  qualifications: '',
  biography: '',
  hospital_id: '',
  phone: '',
  email: '',
  is_active: true,
}

const specialtySuggestions = [
  'Neonatology',
  'Pediatrics',
  'Neonatal Intensive Care',
  'Pediatric Surgery',
  'Obstetrics and Gynecology',
  'Pediatric Cardiology',
  'Pediatric Neurology',
  'Pediatric Pulmonology',
  'Pediatric Nutrition',
  'Lactation Consulting',
]

const allowedImageTypes = ['image/jpeg', 'image/png', 'image/webp']

function formatDate(value, language) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'

  return date.toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function AdminDoctors() {
  const { t, language } = useLocale()
  const [doctors, setDoctors] = useState([])
  const [hospitals, setHospitals] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [success, setSuccess] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [search, setSearch] = useState('')
  const [specialtyFilter, setSpecialtyFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [imageFile, setImageFile] = useState(null)
  const [removeImage, setRemoveImage] = useState(false)
  const [statusSavingId, setStatusSavingId] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const imageInputRef = useRef(null)

  function resetForm() {
    setIsFormOpen(false)
    setEditingId(null)
    setForm(emptyForm)
    setFieldErrors({})
    setFormError('')
    setImageFile(null)
    setRemoveImage(false)
    if (imageInputRef.current) imageInputRef.current.value = ''
  }

  function closeForm() {
    if (saving) return
    resetForm()
  }

  function closeDeleteDialog() {
    if (deleting) return
    setDeleteTarget(null)
  }

  const formDialogRef = useDialogA11y(isFormOpen, closeForm)
  const deleteDialogRef = useDialogA11y(Boolean(deleteTarget), closeDeleteDialog)

  useEffect(() => {
    const controller = new AbortController()

    Promise.all([
      apiRequest('/api/admin/doctors', { signal: controller.signal }),
      apiRequest('/api/hospitals', { signal: controller.signal }).catch(() => null),
    ])
      .then(([doctorsPayload, hospitalsPayload]) => {
        if (!Array.isArray(doctorsPayload.data)) {
          throw new Error('The server returned an invalid doctor list.')
        }
        setDoctors(doctorsPayload.data)
        if (hospitalsPayload && Array.isArray(hospitalsPayload.data)) {
          setHospitals(hospitalsPayload.data)
        }
        setLoadError('')
      })
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setLoadError(error.message || 'Doctors could not be loaded.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [reloadKey])

  const previewUrl = useMemo(
    () => (imageFile ? URL.createObjectURL(imageFile) : ''),
    [imageFile]
  )

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  const specialties = useMemo(() => {
    const values = new Set(doctors.map((doctor) => doctor.specialty).filter(Boolean))
    specialtySuggestions.forEach((value) => values.add(value))
    return Array.from(values).sort((a, b) => a.localeCompare(b))
  }, [doctors])

  const filteredDoctors = useMemo(() => {
    const query = search.trim().toLowerCase()

    return doctors.filter((doctor) => {
      const matchesSearch = !query
        || [doctor.name, doctor.specialty, doctor.hospital?.name, doctor.email, doctor.phone]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(query))
      const matchesSpecialty = specialtyFilter === 'all' || doctor.specialty === specialtyFilter
      const matchesStatus = statusFilter === 'all'
        || (statusFilter === 'active' ? doctor.is_active : !doctor.is_active)

      return matchesSearch && matchesSpecialty && matchesStatus
    })
  }, [doctors, search, specialtyFilter, statusFilter])

  const stats = useMemo(() => ({
    total: doctors.length,
    active: doctors.filter((doctor) => doctor.is_active).length,
    specialties: new Set(doctors.map((doctor) => doctor.specialty).filter(Boolean)).size,
  }), [doctors])

  function changeField(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
    setFieldErrors((current) => ({ ...current, [field]: '' }))
    setFormError('')
  }

  function openCreate() {
    setEditingId(null)
    setForm(emptyForm)
    setFieldErrors({})
    setFormError('')
    setImageFile(null)
    setRemoveImage(false)
    if (imageInputRef.current) imageInputRef.current.value = ''
    setIsFormOpen(true)
    setActionError('')
    setSuccess('')
  }

  function openEdit(doctor) {
    setEditingId(doctor.id)
    setForm({
      name: doctor.name || '',
      specialty: doctor.specialty || '',
      qualifications: doctor.qualifications || '',
      biography: doctor.biography || '',
      hospital_id: doctor.hospital_id ? String(doctor.hospital_id) : '',
      phone: doctor.phone || '',
      email: doctor.email || '',
      is_active: Boolean(doctor.is_active),
    })
    setFieldErrors({})
    setFormError('')
    setImageFile(null)
    setRemoveImage(false)
    if (imageInputRef.current) imageInputRef.current.value = ''
    setIsFormOpen(true)
    setActionError('')
    setSuccess('')
  }

  function handleImageChange(event) {
    const file = event.target.files?.[0]
    setFieldErrors((current) => ({ ...current, image: '' }))

    if (!file) {
      setImageFile(null)
      return
    }

    if (!allowedImageTypes.includes(file.type)) {
      setFieldErrors((current) => ({
        ...current,
        image: 'Upload a JPEG, PNG, or WebP image.',
      }))
      setImageFile(null)
      event.target.value = ''
      return
    }

    if (file.size > 2 * 1024 * 1024) {
      setFieldErrors((current) => ({
        ...current,
        image: 'The image must not be larger than 2 MB.',
      }))
      setImageFile(null)
      event.target.value = ''
      return
    }

    setImageFile(file)
    setRemoveImage(false)
  }

  async function submitForm(event) {
    event.preventDefault()
    if (saving) return

    if (!form.name.trim() || !form.specialty.trim()) {
      setFieldErrors((current) => ({
        ...current,
        name: form.name.trim() ? '' : t('Full name is required.'),
        specialty: form.specialty.trim() ? '' : t('Medical specialty is required.'),
      }))
      setFormError(t('Review the highlighted fields and try again.'))
      return
    }

    setSaving(true)
    setFieldErrors({})
    setFormError('')

    const data = new FormData()
    data.append('name', form.name.trim())
    data.append('specialty', form.specialty.trim())
    data.append('qualifications', form.qualifications.trim())
    data.append('biography', form.biography.trim())
    data.append('hospital_id', form.hospital_id || '')
    data.append('phone', form.phone.trim())
    data.append('email', form.email.trim())
    data.append('is_active', form.is_active ? '1' : '0')
    if (imageFile) data.append('image', imageFile)
    if (removeImage) data.append('remove_image', '1')
    if (editingId) data.append('_method', 'PATCH')

    try {
      const response = await apiRequest(
        editingId ? `/api/admin/doctors/${editingId}` : '/api/admin/doctors',
        {
          method: 'POST',
          body: data,
        }
      )

      if (editingId) {
        setDoctors((current) => current.map((doctor) => (
          doctor.id === editingId ? response.data : doctor
        )))
      } else {
        setDoctors((current) => [response.data, ...current])
      }

      setSuccess(editingId ? 'Doctor updated.' : 'Doctor created.')
      resetForm()
    } catch (error) {
      if (error instanceof ApiError && error.status === 422) {
        setFieldErrors(Object.fromEntries(
          Object.entries(error.errors).map(([field, messages]) => [field, messages[0]])
        ))
        setFormError('Review the highlighted fields and try again.')
      } else {
        setFormError(error.message || 'The doctor could not be saved.')
      }
    } finally {
      setSaving(false)
    }
  }

  async function toggleStatus(doctor) {
    if (statusSavingId !== null) return

    setStatusSavingId(doctor.id)
    setActionError('')
    setSuccess('')

    try {
      const response = await apiRequest(`/api/admin/doctors/${doctor.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !doctor.is_active }),
      })
      setDoctors((current) => current.map((entry) => (
        entry.id === doctor.id ? response.data : entry
      )))
      setSuccess(response.data.is_active ? 'Doctor activated.' : 'Doctor deactivated.')
    } catch (error) {
      setActionError(error.message || 'The doctor status could not be updated.')
    } finally {
      setStatusSavingId(null)
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return

    setDeleting(true)
    setActionError('')
    setSuccess('')

    try {
      await apiRequest(`/api/admin/doctors/${deleteTarget.id}`, { method: 'DELETE' })
      setDoctors((current) => current.filter((doctor) => doctor.id !== deleteTarget.id))
      setSuccess('Doctor deleted.')
      setDeleteTarget(null)
      if (editingId === deleteTarget.id) closeForm()
    } catch (error) {
      setActionError(error.message || 'The doctor could not be deleted.')
    } finally {
      setDeleting(false)
    }
  }

  function retry() {
    setLoading(true)
    setLoadError('')
    setReloadKey((current) => current + 1)
  }

  return (
    <div className="sa-users-page sa-catalog-page">
      <header className="sa-users-heading sa-catalog-heading">
        <div className="sa-users-title">
          <span className="sa-users-title-icon" aria-hidden="true">
            <Icon name="stethoscope" size={21} />
          </span>
          <div>
            <span className="sa-eyebrow">{t('DANNA ADMINISTRATION')}</span>
            <h1>{t('Doctors')}</h1>
            <p>{t('Manage the doctors displayed in the DANNA mobile directory.')}</p>
          </div>
        </div>
        <button className="sa-primary-button" type="button" onClick={openCreate}>
          <Icon name="plus" size={17} />
          {t('Add doctor')}
        </button>
      </header>

      {success && <div className="sa-users-feedback is-success" role="status">{t(success)}</div>}
      {actionError && <div className="sa-users-feedback" role="alert">{t(actionError)}</div>}

      <section className="sa-catalog-stats" aria-label={t('Doctor summary')}>
        <article className="sa-card sa-catalog-stat">
          <span className="sa-catalog-stat-icon teal"><Icon name="stethoscope" size={20} /></span>
          <span><small>{t('Total doctors')}</small><strong>{stats.total}</strong></span>
        </article>
        <article className="sa-card sa-catalog-stat">
          <span className="sa-catalog-stat-icon amber"><Icon name="checkCircle" size={20} /></span>
          <span><small>{t('Active doctors')}</small><strong>{stats.active}</strong></span>
        </article>
        <article className="sa-card sa-catalog-stat">
          <span className="sa-catalog-stat-icon blue"><Icon name="heartPulse" size={20} /></span>
          <span><small>{t('Medical specialties')}</small><strong>{stats.specialties}</strong></span>
        </article>
      </section>

      <section className="sa-card sa-table-card" aria-labelledby="doctor-directory-heading">
        <div className="sa-card-head sa-catalog-card-head">
          <div>
            <h2 id="doctor-directory-heading">{t('Doctor directory')}</h2>
            <p>{t('Search, filter, and maintain every doctor record.')}</p>
          </div>
          {!loading && !loadError && (
            <span className="sa-users-count">
              {t('{count} doctors', { count: filteredDoctors.length })}
            </span>
          )}
        </div>

        <div className="sa-catalog-toolbar">
          <label className="sa-users-search">
            <Icon name="search" size={18} />
            <span className="visually-hidden">{t('Search doctors by name')}</span>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('Search doctors by name')}
            />
            {search && (
              <button
                aria-label={t('Clear search')}
                className="sa-users-search-clear"
                onClick={() => setSearch('')}
                type="button"
              >
                <Icon name="x" size={15} />
              </button>
            )}
          </label>

          <label className="sa-catalog-select">
            <span className="visually-hidden">{t('Filter by specialty')}</span>
            <select
              value={specialtyFilter}
              onChange={(event) => setSpecialtyFilter(event.target.value)}
            >
              <option value="all">{t('All specialties')}</option>
              {specialties.map((specialty) => (
                <option key={specialty} value={specialty}>{specialty}</option>
              ))}
            </select>
          </label>

          <label className="sa-catalog-select">
            <span className="visually-hidden">{t('Filter by status')}</span>
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="all">{t('All statuses')}</option>
              <option value="active">{t('Active')}</option>
              <option value="inactive">{t('Inactive')}</option>
            </select>
          </label>
        </div>

        {loadError ? (
          <div className="sa-users-state is-error" role="alert">
            <p>{t(loadError)}</p>
            <button type="button" className="sa-secondary-button" onClick={retry}>{t('Retry')}</button>
          </div>
        ) : (
          <div className="sa-table-wrap">
            <table className="sa-table sa-users-table sa-catalog-table">
              <thead>
                <tr>
                  <th scope="col">{t('Doctor')}</th>
                  <th scope="col">{t('Specialty')}</th>
                  <th scope="col">{t('Hospital')}</th>
                  <th scope="col">{t('Contact')}</th>
                  <th scope="col">{t('Status')}</th>
                  <th scope="col">{t('Created')}</th>
                  <th scope="col"><span className="visually-hidden">{t('Actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  Array.from({ length: 5 }, (_, index) => (
                    <tr className="sa-table-skeleton-row" key={`doctor-skeleton-${index}`} aria-hidden="true">
                      <td colSpan="7"><span className="sa-skeleton" /></td>
                    </tr>
                  ))
                ) : filteredDoctors.length === 0 ? (
                  <tr>
                    <td colSpan="7">
                      <div className="sa-table-empty">
                        <Icon name="stethoscope" size={27} />
                        <strong>{t(doctors.length === 0 ? 'No doctors found' : 'No doctors match the current filters.')}</strong>
                        <span>
                          {t(doctors.length === 0
                            ? 'Add your first doctor to build the directory.'
                            : 'Try another search or filter.')}
                        </span>
                      </div>
                    </td>
                  </tr>
                ) : filteredDoctors.map((doctor) => (
                  <tr key={doctor.id} className="sa-users-row">
                    <td data-label={t('Doctor')}>
                      <span className="sa-users-identity">
                        <span className="sa-catalog-avatar">
                          {doctor.image_url ? (
                            <img alt="" loading="lazy" src={doctor.image_url} />
                          ) : (
                            <Icon name="stethoscope" size={18} />
                          )}
                        </span>
                        <span className="sa-users-identity-copy">
                          <strong>{doctor.name}</strong>
                          <small>{doctor.qualifications || t('No qualifications added')}</small>
                        </span>
                      </span>
                    </td>
                    <td data-label={t('Specialty')}>
                      <span className="sa-catalog-tag">{doctor.specialty}</span>
                    </td>
                    <td data-label={t('Hospital')}>
                      <span className="sa-users-hospital">
                        <Icon name="building" size={16} />
                        <span>{doctor.hospital?.name || t('Not associated')}</span>
                      </span>
                    </td>
                    <td data-label={t('Contact')}>
                      <span className="sa-catalog-contact">
                        <span>{doctor.phone || '—'}</span>
                        <small>{doctor.email || '—'}</small>
                      </span>
                    </td>
                    <td data-label={t('Status')}>
                      <button
                        className={`sa-catalog-status ${doctor.is_active ? 'is-active' : 'is-inactive'}`}
                        type="button"
                        disabled={statusSavingId === doctor.id}
                        onClick={() => toggleStatus(doctor)}
                        title={t(doctor.is_active ? 'Deactivate' : 'Activate')}
                      >
                        <i aria-hidden="true" />
                        {t(statusSavingId === doctor.id
                          ? 'Updating…'
                          : doctor.is_active ? 'Active' : 'Inactive')}
                      </button>
                    </td>
                    <td data-label={t('Created')} className="sa-muted-cell">
                      {formatDate(doctor.created_at, language)}
                    </td>
                    <td data-label={t('Actions')}>
                      <div className="sa-catalog-actions">
                        <button
                          aria-label={t('Edit {name}', { name: doctor.name })}
                          className="sa-icon-button sa-catalog-action"
                          type="button"
                          title={t('Edit')}
                          onClick={() => openEdit(doctor)}
                        >
                          <Icon name="edit" size={16} />
                        </button>
                        <button
                          aria-label={t('Delete {name}', { name: doctor.name })}
                          className="sa-icon-button sa-catalog-action is-danger"
                          type="button"
                          title={t('Delete')}
                          onClick={() => setDeleteTarget(doctor)}
                        >
                          <Icon name="trash" size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {isFormOpen && (
        <div className="lifecycle-dialog-backdrop">
          <section
            ref={formDialogRef}
            tabIndex={-1}
            className="lifecycle-dialog sa-crud-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="doctor-form-heading"
          >
            <div className="sa-crud-dialog-head">
              <div>
                <span className="sa-eyebrow">{t(editingId ? 'EDIT RECORD' : 'NEW RECORD')}</span>
                <h2 id="doctor-form-heading">{t(editingId ? 'Edit doctor' : 'Add a new doctor')}</h2>
                <p>{t('Doctor details are saved to the DANNA database and shown in the mobile directory when active.')}</p>
              </div>
              <button
                aria-label={t('Close')}
                className="sa-icon-button"
                type="button"
                onClick={closeForm}
                disabled={saving}
              >
                <Icon name="x" size={18} />
              </button>
            </div>

            {formError && <div className="sa-users-feedback" role="alert">{t(formError)}</div>}

            <form className="sa-crud-form" onSubmit={submitForm}>
              <div className="sa-crud-grid">
                <label className="sa-crud-field">
                  <span>{t('Full name')} *</span>
                  <input
                    type="text"
                    maxLength={255}
                    required
                    value={form.name}
                    onChange={(event) => changeField('name', event.target.value)}
                    aria-invalid={Boolean(fieldErrors.name)}
                  />
                  {fieldErrors.name && <small className="hospital-field-error">{t(fieldErrors.name)}</small>}
                </label>

                <label className="sa-crud-field">
                  <span>{t('Medical specialty')} *</span>
                  <input
                    type="text"
                    list="doctor-specialty-options"
                    maxLength={120}
                    required
                    value={form.specialty}
                    onChange={(event) => changeField('specialty', event.target.value)}
                    aria-invalid={Boolean(fieldErrors.specialty)}
                  />
                  <datalist id="doctor-specialty-options">
                    {specialties.map((specialty) => (
                      <option key={specialty} value={specialty} />
                    ))}
                  </datalist>
                  {fieldErrors.specialty && <small className="hospital-field-error">{t(fieldErrors.specialty)}</small>}
                </label>

                <label className="sa-crud-field">
                  <span>{t('Associated hospital (optional)')}</span>
                  <select
                    value={form.hospital_id}
                    onChange={(event) => changeField('hospital_id', event.target.value)}
                  >
                    <option value="">{t('No hospital association')}</option>
                    {hospitals.map((hospital) => (
                      <option key={hospital.id} value={hospital.id}>{hospital.name}</option>
                    ))}
                  </select>
                  {fieldErrors.hospital_id && <small className="hospital-field-error">{t(fieldErrors.hospital_id)}</small>}
                </label>

                <label className="sa-crud-field">
                  <span>{t('Phone number')}</span>
                  <input
                    type="tel"
                    maxLength={32}
                    value={form.phone}
                    onChange={(event) => changeField('phone', event.target.value)}
                    aria-invalid={Boolean(fieldErrors.phone)}
                  />
                  {fieldErrors.phone && <small className="hospital-field-error">{t(fieldErrors.phone)}</small>}
                </label>

                <label className="sa-crud-field">
                  <span>{t('Email address')}</span>
                  <input
                    type="email"
                    maxLength={255}
                    value={form.email}
                    onChange={(event) => changeField('email', event.target.value)}
                    aria-invalid={Boolean(fieldErrors.email)}
                  />
                  {fieldErrors.email && <small className="hospital-field-error">{t(fieldErrors.email)}</small>}
                </label>

                <label className="sa-crud-field sa-crud-field-wide">
                  <span>{t('Academic qualifications and experience')}</span>
                  <textarea
                    rows={3}
                    maxLength={2000}
                    value={form.qualifications}
                    onChange={(event) => changeField('qualifications', event.target.value)}
                    aria-invalid={Boolean(fieldErrors.qualifications)}
                  />
                  {fieldErrors.qualifications && <small className="hospital-field-error">{t(fieldErrors.qualifications)}</small>}
                </label>

                <label className="sa-crud-field sa-crud-field-wide">
                  <span>{t('Professional biography')}</span>
                  <textarea
                    rows={4}
                    maxLength={5000}
                    value={form.biography}
                    onChange={(event) => changeField('biography', event.target.value)}
                    aria-invalid={Boolean(fieldErrors.biography)}
                  />
                  {fieldErrors.biography && <small className="hospital-field-error">{t(fieldErrors.biography)}</small>}
                </label>

                <div className="sa-crud-field sa-crud-field-wide">
                  <span>{t('Profile image')}</span>
                  <div className="sa-crud-image">
                    <span className="sa-crud-image-preview">
                      {previewUrl || (!removeImage && editingId && doctors.find((doctor) => doctor.id === editingId)?.image_url) ? (
                        <img
                          alt={t('Doctor profile image preview')}
                          src={previewUrl || doctors.find((doctor) => doctor.id === editingId)?.image_url}
                        />
                      ) : (
                        <Icon name="stethoscope" size={24} />
                      )}
                    </span>
                    <div className="sa-crud-image-controls">
                      <input
                        accept="image/jpeg,image/png,image/webp"
                        id="doctor-image"
                        ref={imageInputRef}
                        type="file"
                        onChange={handleImageChange}
                      />
                      <span className="sa-crud-hint">{t('Upload a JPEG, PNG, or WebP image up to 2 MB.')}</span>
                      {editingId && !removeImage && !imageFile && doctors.find((doctor) => doctor.id === editingId)?.image_url && (
                        <button
                          className="sa-crud-link-button"
                          type="button"
                          onClick={() => {
                            setRemoveImage(true)
                            setImageFile(null)
                            if (imageInputRef.current) imageInputRef.current.value = ''
                          }}
                        >
                          {t('Remove current image')}
                        </button>
                      )}
                      {removeImage && (
                        <span className="sa-crud-hint">{t('The current image will be removed when you save.')}</span>
                      )}
                    </div>
                  </div>
                  {fieldErrors.image && <small className="hospital-field-error">{t(fieldErrors.image)}</small>}
                </div>

                <label className="sa-crud-check sa-crud-field-wide">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(event) => changeField('is_active', event.target.checked)}
                  />
                  <span>
                    <strong>{t('Active doctor')}</strong>
                    <small>{t('Active doctors are visible in the mobile directory.')}</small>
                  </span>
                </label>
              </div>

              <div className="sa-crud-actions">
                <button className="sa-primary-button" type="submit" disabled={saving}>
                  {t(saving ? 'Saving…' : editingId ? 'Save doctor' : 'Create doctor')}
                </button>
                <button className="sa-secondary-button" type="button" onClick={closeForm} disabled={saving}>
                  {t('Cancel')}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {deleteTarget && (
        <div className="lifecycle-dialog-backdrop">
          <section
            ref={deleteDialogRef}
            tabIndex={-1}
            className="lifecycle-dialog sa-crud-dialog sa-confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-doctor-heading"
          >
            <span className="sa-confirm-icon" aria-hidden="true"><Icon name="trash" size={24} /></span>
            <h2 id="delete-doctor-heading">{t('Delete doctor?')}</h2>
            <p>{t('Are you sure you want to delete {name}? This action cannot be undone.', { name: deleteTarget.name })}</p>
            <div className="sa-crud-actions">
              <button className="sa-danger-button" type="button" onClick={confirmDelete} disabled={deleting}>
                {t(deleting ? 'Deleting…' : 'Delete doctor')}
              </button>
              <button className="sa-secondary-button" type="button" onClick={closeDeleteDialog} disabled={deleting}>
                {t('Cancel')}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}

export default AdminDoctors
