import { useEffect, useMemo, useRef, useState } from 'react'
import { ApiError, apiRequest } from '../api'
import { useDialogA11y } from '../useDialogA11y'
import { useLocale } from '../i18n'
import Icon from '../components/Icon'
import '../App.css'

const emptyProductForm = {
  name: '',
  description: '',
  price: '',
  product_category_id: '',
  stock_quantity: '0',
  is_available: true,
  is_visible: true,
}

const emptyCategoryForm = {
  name: '',
  description: '',
}

const allowedImageTypes = ['image/jpeg', 'image/png', 'image/webp']

function formatPrice(value, language) {
  const amount = Number(value)
  return new Intl.NumberFormat(language === 'ar' ? 'ar-EG' : 'en-EG', {
    style: 'currency',
    currency: 'EGP',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0)
}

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

function AdminStore() {
  const { t, language } = useLocale()
  const [products, setProducts] = useState([])
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [success, setSuccess] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [availabilityFilter, setAvailabilityFilter] = useState('all')
  const [visibilityFilter, setVisibilityFilter] = useState('all')
  const [statusSavingKey, setStatusSavingKey] = useState('')

  const [isProductOpen, setIsProductOpen] = useState(false)
  const [editingProductId, setEditingProductId] = useState(null)
  const [productForm, setProductForm] = useState(emptyProductForm)
  const [productErrors, setProductErrors] = useState({})
  const [productFormError, setProductFormError] = useState('')
  const [savingProduct, setSavingProduct] = useState(false)
  const [productImage, setProductImage] = useState(null)
  const [removeProductImage, setRemoveProductImage] = useState(false)
  const productImageInputRef = useRef(null)

  const [isCategoryOpen, setIsCategoryOpen] = useState(false)
  const [editingCategoryId, setEditingCategoryId] = useState(null)
  const [categoryForm, setCategoryForm] = useState(emptyCategoryForm)
  const [categoryErrors, setCategoryErrors] = useState({})
  const [categoryFormError, setCategoryFormError] = useState('')
  const [savingCategory, setSavingCategory] = useState(false)

  const [deleteProductTarget, setDeleteProductTarget] = useState(null)
  const [deleteCategoryTarget, setDeleteCategoryTarget] = useState(null)
  const [deletingProduct, setDeletingProduct] = useState(false)
  const [deletingCategory, setDeletingCategory] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  function resetProductForm() {
    setIsProductOpen(false)
    setEditingProductId(null)
    setProductForm(emptyProductForm)
    setProductErrors({})
    setProductFormError('')
    setProductImage(null)
    setRemoveProductImage(false)
    if (productImageInputRef.current) productImageInputRef.current.value = ''
  }

  function closeProductForm() {
    if (savingProduct) return
    resetProductForm()
  }

  function resetCategoryForm() {
    setIsCategoryOpen(false)
    setEditingCategoryId(null)
    setCategoryForm(emptyCategoryForm)
    setCategoryErrors({})
    setCategoryFormError('')
  }

  function closeCategoryForm() {
    if (savingCategory) return
    resetCategoryForm()
  }

  function closeDeleteProduct() {
    if (deletingProduct) return
    setDeleteProductTarget(null)
    setDeleteError('')
  }

  function closeDeleteCategory() {
    if (deletingCategory) return
    setDeleteCategoryTarget(null)
    setDeleteError('')
  }

  const productDialogRef = useDialogA11y(isProductOpen, closeProductForm)
  const categoryDialogRef = useDialogA11y(isCategoryOpen, closeCategoryForm)
  const deleteProductDialogRef = useDialogA11y(Boolean(deleteProductTarget), closeDeleteProduct)
  const deleteCategoryDialogRef = useDialogA11y(Boolean(deleteCategoryTarget), closeDeleteCategory)

  useEffect(() => {
    const controller = new AbortController()

    Promise.all([
      apiRequest('/api/admin/products', { signal: controller.signal }),
      apiRequest('/api/admin/product-categories', { signal: controller.signal }),
    ])
      .then(([productsPayload, categoriesPayload]) => {
        if (!Array.isArray(productsPayload.data) || !Array.isArray(categoriesPayload.data)) {
          throw new Error('The server returned incomplete store data.')
        }
        setProducts(productsPayload.data)
        setCategories(categoriesPayload.data)
        setLoadError('')
      })
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setLoadError(error.message || 'Store data could not be loaded.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [reloadKey])

  const productPreviewUrl = useMemo(
    () => (productImage ? URL.createObjectURL(productImage) : ''),
    [productImage]
  )

  useEffect(() => () => {
    if (productPreviewUrl) URL.revokeObjectURL(productPreviewUrl)
  }, [productPreviewUrl])

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase()

    return products.filter((product) => {
      const matchesSearch = !query
        || [product.name, product.description, product.category?.name]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(query))
      const matchesCategory = categoryFilter === 'all'
        || String(product.product_category_id) === categoryFilter
      const matchesAvailability = availabilityFilter === 'all'
        || (availabilityFilter === 'available' ? product.is_available : !product.is_available)
      const matchesVisibility = visibilityFilter === 'all'
        || (visibilityFilter === 'visible' ? product.is_visible : !product.is_visible)

      return matchesSearch && matchesCategory && matchesAvailability && matchesVisibility
    })
  }, [products, search, categoryFilter, availabilityFilter, visibilityFilter])

  const stats = useMemo(() => ({
    total: products.length,
    visible: products.filter((product) => product.is_visible).length,
    unavailable: products.filter((product) => !product.is_available).length,
    categories: categories.length,
  }), [products, categories])

  async function syncCategories() {
    try {
      const payload = await apiRequest('/api/admin/product-categories')
      if (Array.isArray(payload.data)) setCategories(payload.data)
    } catch {
      // The product list remains authoritative; category counts refresh on reload.
    }
  }

  function openCreateProduct() {
    if (categories.length === 0) {
      setActionError(t('Add a category before creating products.'))
      return
    }

    setEditingProductId(null)
    setProductForm({
      ...emptyProductForm,
      product_category_id: String(categories[0].id),
    })
    setProductErrors({})
    setProductFormError('')
    setProductImage(null)
    setRemoveProductImage(false)
    if (productImageInputRef.current) productImageInputRef.current.value = ''
    setIsProductOpen(true)
    setActionError('')
    setSuccess('')
  }

  function openEditProduct(product) {
    setEditingProductId(product.id)
    setProductForm({
      name: product.name || '',
      description: product.description || '',
      price: String(product.price ?? ''),
      product_category_id: String(product.product_category_id ?? ''),
      stock_quantity: String(product.stock_quantity ?? 0),
      is_available: Boolean(product.is_available),
      is_visible: Boolean(product.is_visible),
    })
    setProductErrors({})
    setProductFormError('')
    setProductImage(null)
    setRemoveProductImage(false)
    if (productImageInputRef.current) productImageInputRef.current.value = ''
    setIsProductOpen(true)
    setActionError('')
    setSuccess('')
  }

  function openCreateCategory() {
    setEditingCategoryId(null)
    setCategoryForm(emptyCategoryForm)
    setCategoryErrors({})
    setCategoryFormError('')
    setIsCategoryOpen(true)
    setActionError('')
    setSuccess('')
  }

  function openEditCategory(category) {
    setEditingCategoryId(category.id)
    setCategoryForm({
      name: category.name || '',
      description: category.description || '',
    })
    setCategoryErrors({})
    setCategoryFormError('')
    setIsCategoryOpen(true)
    setActionError('')
    setSuccess('')
  }

  function changeProductField(field, value) {
    setProductForm((current) => ({ ...current, [field]: value }))
    setProductErrors((current) => ({ ...current, [field]: '' }))
    setProductFormError('')
  }

  function changeCategoryField(field, value) {
    setCategoryForm((current) => ({ ...current, [field]: value }))
    setCategoryErrors((current) => ({ ...current, [field]: '' }))
    setCategoryFormError('')
  }

  function handleProductImageChange(event) {
    const file = event.target.files?.[0]
    setProductErrors((current) => ({ ...current, image: '' }))

    if (!file) {
      setProductImage(null)
      return
    }

    if (!allowedImageTypes.includes(file.type)) {
      setProductErrors((current) => ({
        ...current,
        image: 'Upload a JPEG, PNG, or WebP image.',
      }))
      setProductImage(null)
      event.target.value = ''
      return
    }

    if (file.size > 2 * 1024 * 1024) {
      setProductErrors((current) => ({
        ...current,
        image: 'The image must not be larger than 2 MB.',
      }))
      setProductImage(null)
      event.target.value = ''
      return
    }

    setProductImage(file)
    setRemoveProductImage(false)
  }

  async function submitProduct(event) {
    event.preventDefault()
    if (savingProduct) return

    const errors = {}
    const price = Number(productForm.price)
    const stock = Number(productForm.stock_quantity)

    if (!productForm.name.trim()) errors.name = 'Product name is required.'
    if (!productForm.product_category_id) errors.product_category_id = 'Choose a category.'
    if (productForm.price === '' || !Number.isFinite(price) || price < 0) {
      errors.price = 'Enter a valid price.'
    }
    if (productForm.stock_quantity === ''
      || !Number.isInteger(stock)
      || stock < 0) {
      errors.stock_quantity = 'Enter a valid stock quantity.'
    }

    if (Object.keys(errors).length > 0) {
      setProductErrors(errors)
      setProductFormError(t('Review the highlighted fields and try again.'))
      return
    }

    setSavingProduct(true)
    setProductErrors({})
    setProductFormError('')

    const data = new FormData()
    data.append('name', productForm.name.trim())
    data.append('description', productForm.description.trim())
    data.append('price', String(productForm.price))
    data.append('product_category_id', productForm.product_category_id)
    data.append('stock_quantity', String(productForm.stock_quantity))
    data.append('is_available', productForm.is_available ? '1' : '0')
    data.append('is_visible', productForm.is_visible ? '1' : '0')
    if (productImage) data.append('image', productImage)
    if (removeProductImage) data.append('remove_image', '1')
    if (editingProductId) data.append('_method', 'PATCH')

    try {
      const response = await apiRequest(
        editingProductId ? `/api/admin/products/${editingProductId}` : '/api/admin/products',
        { method: 'POST', body: data }
      )

      if (editingProductId) {
        setProducts((current) => current.map((product) => (
          product.id === editingProductId ? response.data : product
        )))
      } else {
        setProducts((current) => [response.data, ...current])
      }

      await syncCategories()
      setSuccess(editingProductId ? 'Product updated.' : 'Product created.')
      resetProductForm()
    } catch (error) {
      if (error instanceof ApiError && error.status === 422) {
        setProductErrors(Object.fromEntries(
          Object.entries(error.errors).map(([field, messages]) => [field, messages[0]])
        ))
        setProductFormError('Review the highlighted fields and try again.')
      } else {
        setProductFormError(error.message || 'The product could not be saved.')
      }
    } finally {
      setSavingProduct(false)
    }
  }

  async function submitCategory(event) {
    event.preventDefault()
    if (savingCategory) return

    if (!categoryForm.name.trim()) {
      setCategoryErrors({ name: 'Category name is required.' })
      setCategoryFormError(t('Review the highlighted fields and try again.'))
      return
    }

    setSavingCategory(true)
    setCategoryErrors({})
    setCategoryFormError('')

    try {
      const response = await apiRequest(
        editingCategoryId
          ? `/api/admin/product-categories/${editingCategoryId}`
          : '/api/admin/product-categories',
        {
          method: editingCategoryId ? 'PATCH' : 'POST',
          body: JSON.stringify({
            name: categoryForm.name.trim(),
            description: categoryForm.description.trim(),
          }),
        }
      )

      if (editingCategoryId) {
        setCategories((current) => current
          .map((category) => (
            category.id === editingCategoryId ? response.data : category
          ))
          .sort((a, b) => a.name.localeCompare(b.name)))
        setProducts((current) => current.map((product) => (
          product.product_category_id === editingCategoryId
            ? { ...product, category: { id: response.data.id, name: response.data.name } }
            : product
        )))
      } else {
        setCategories((current) => [...current, response.data]
          .sort((a, b) => a.name.localeCompare(b.name)))
      }

      setSuccess(editingCategoryId ? 'Product category updated.' : 'Product category created.')
      resetCategoryForm()
    } catch (error) {
      if (error instanceof ApiError && error.status === 422) {
        setCategoryErrors(Object.fromEntries(
          Object.entries(error.errors).map(([field, messages]) => [field, messages[0]])
        ))
        setCategoryFormError('Review the highlighted fields and try again.')
      } else {
        setCategoryFormError(error.message || 'The product category could not be saved.')
      }
    } finally {
      setSavingCategory(false)
    }
  }

  async function toggleProductStatus(product, field) {
    const key = `${product.id}:${field}`
    if (statusSavingKey) return

    setStatusSavingKey(key)
    setActionError('')
    setSuccess('')

    try {
      const response = await apiRequest(`/api/admin/products/${product.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ [field]: !product[field] }),
      })
      setProducts((current) => current.map((entry) => (
        entry.id === product.id ? response.data : entry
      )))

      if (field === 'is_available') {
        setSuccess(response.data.is_available ? 'Product marked available.' : 'Product marked unavailable.')
      } else {
        setSuccess(response.data.is_visible ? 'Product shown in the store.' : 'Product hidden from the store.')
      }
    } catch (error) {
      setActionError(error.message || 'The product status could not be updated.')
    } finally {
      setStatusSavingKey('')
    }
  }

  async function confirmDeleteProduct() {
    if (!deleteProductTarget || deletingProduct) return

    setDeletingProduct(true)
    setDeleteError('')

    try {
      await apiRequest(`/api/admin/products/${deleteProductTarget.id}`, { method: 'DELETE' })
      setProducts((current) => current.filter((product) => product.id !== deleteProductTarget.id))
      await syncCategories()
      setSuccess('Product deleted.')
      setDeleteProductTarget(null)
    } catch (error) {
      setDeleteError(error.message || 'The product could not be deleted.')
    } finally {
      setDeletingProduct(false)
    }
  }

  async function confirmDeleteCategory() {
    if (!deleteCategoryTarget || deletingCategory) return

    setDeletingCategory(true)
    setDeleteError('')

    try {
      await apiRequest(`/api/admin/product-categories/${deleteCategoryTarget.id}`, {
        method: 'DELETE',
      })
      setCategories((current) => current.filter((category) => category.id !== deleteCategoryTarget.id))
      setSuccess('Product category deleted.')
      setDeleteCategoryTarget(null)
    } catch (error) {
      setDeleteError(error.message || 'The product category could not be deleted.')
    } finally {
      setDeletingCategory(false)
    }
  }

  function retry() {
    setLoading(true)
    setLoadError('')
    setReloadKey((current) => current + 1)
  }

  const editingProduct = editingProductId
    ? products.find((product) => product.id === editingProductId)
    : null
  const currentProductImage = productPreviewUrl
    || (!removeProductImage ? editingProduct?.image_url : '')

  return (
    <div className="sa-users-page sa-catalog-page">
      <header className="sa-users-heading sa-catalog-heading">
        <div className="sa-users-title">
          <span className="sa-users-title-icon" aria-hidden="true">
            <Icon name="store" size={21} />
          </span>
          <div>
            <span className="sa-eyebrow">{t('DANNA ADMINISTRATION')}</span>
            <h1>{t('Store')}</h1>
            <p>{t('Manage the product catalog, inventory, pricing, and categories for the DANNA store.')}</p>
          </div>
        </div>
        <div className="sa-catalog-heading-actions">
          <button className="sa-secondary-button" type="button" onClick={openCreateCategory}>
            <Icon name="plus" size={16} />
            {t('Add category')}
          </button>
          <button
            className="sa-primary-button"
            type="button"
            onClick={openCreateProduct}
            disabled={categories.length === 0}
            title={t(categories.length === 0 ? 'Add a category before creating products.' : 'Add product')}
          >
            <Icon name="plus" size={17} />
            {t('Add product')}
          </button>
        </div>
      </header>

      {success && <div className="sa-users-feedback is-success" role="status">{t(success)}</div>}
      {actionError && <div className="sa-users-feedback" role="alert">{t(actionError)}</div>}

      <section className="sa-catalog-stats" aria-label={t('Store summary')}>
        <article className="sa-card sa-catalog-stat">
          <span className="sa-catalog-stat-icon teal"><Icon name="package" size={20} /></span>
          <span><small>{t('Total products')}</small><strong>{stats.total}</strong></span>
        </article>
        <article className="sa-card sa-catalog-stat">
          <span className="sa-catalog-stat-icon amber"><Icon name="eye" size={20} /></span>
          <span><small>{t('Visible products')}</small><strong>{stats.visible}</strong></span>
        </article>
        <article className="sa-card sa-catalog-stat">
          <span className="sa-catalog-stat-icon rose"><Icon name="alertCircle" size={20} /></span>
          <span><small>{t('Unavailable products')}</small><strong>{stats.unavailable}</strong></span>
        </article>
        <article className="sa-card sa-catalog-stat">
          <span className="sa-catalog-stat-icon blue"><Icon name="layers" size={20} /></span>
          <span><small>{t('Categories')}</small><strong>{stats.categories}</strong></span>
        </article>
      </section>

      <section className="sa-card sa-table-card" aria-labelledby="product-catalog-heading">
        <div className="sa-card-head sa-catalog-card-head">
          <div>
            <h2 id="product-catalog-heading">{t('Product catalog')}</h2>
            <p>{t('Search, filter, and update every product in the store.')}</p>
          </div>
          {!loading && !loadError && (
            <span className="sa-users-count">
              {t('{count} products', { count: filteredProducts.length })}
            </span>
          )}
        </div>

        <div className="sa-catalog-toolbar">
          <label className="sa-users-search">
            <Icon name="search" size={18} />
            <span className="visually-hidden">{t('Search products by name')}</span>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('Search products by name')}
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
            <span className="visually-hidden">{t('Filter by category')}</span>
            <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
              <option value="all">{t('All categories')}</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>{category.name}</option>
              ))}
            </select>
          </label>

          <label className="sa-catalog-select">
            <span className="visually-hidden">{t('Filter by availability')}</span>
            <select
              value={availabilityFilter}
              onChange={(event) => setAvailabilityFilter(event.target.value)}
            >
              <option value="all">{t('All availability')}</option>
              <option value="available">{t('Available')}</option>
              <option value="unavailable">{t('Unavailable')}</option>
            </select>
          </label>

          <label className="sa-catalog-select">
            <span className="visually-hidden">{t('Filter by visibility')}</span>
            <select
              value={visibilityFilter}
              onChange={(event) => setVisibilityFilter(event.target.value)}
            >
              <option value="all">{t('All visibility')}</option>
              <option value="visible">{t('Visible')}</option>
              <option value="hidden">{t('Hidden')}</option>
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
            <table className="sa-table sa-users-table sa-catalog-table sa-product-table">
              <thead>
                <tr>
                  <th scope="col">{t('Product')}</th>
                  <th scope="col">{t('Category')}</th>
                  <th scope="col">{t('Price')}</th>
                  <th scope="col">{t('Stock')}</th>
                  <th scope="col">{t('Availability')}</th>
                  <th scope="col">{t('Visibility')}</th>
                  <th scope="col"><span className="visually-hidden">{t('Actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  Array.from({ length: 5 }, (_, index) => (
                    <tr className="sa-table-skeleton-row" key={`product-skeleton-${index}`} aria-hidden="true">
                      <td colSpan="7"><span className="sa-skeleton" /></td>
                    </tr>
                  ))
                ) : filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan="7">
                      <div className="sa-table-empty">
                        <Icon name="package" size={27} />
                        <strong>{t(products.length === 0 ? 'No products found' : 'No products match the current filters.')}</strong>
                        <span>
                          {t(products.length === 0
                            ? 'Add a category, then add your first product.'
                            : 'Try another search or filter.')}
                        </span>
                      </div>
                    </td>
                  </tr>
                ) : filteredProducts.map((product) => (
                  <tr key={product.id} className="sa-users-row">
                    <td data-label={t('Product')}>
                      <span className="sa-users-identity">
                        <span className="sa-catalog-avatar is-product">
                          {product.image_url ? (
                            <img alt="" loading="lazy" src={product.image_url} />
                          ) : (
                            <Icon name="package" size={18} />
                          )}
                        </span>
                        <span className="sa-users-identity-copy">
                          <strong>{product.name}</strong>
                          <small>{product.description || t('No description added')}</small>
                        </span>
                      </span>
                    </td>
                    <td data-label={t('Category')}>
                      <span className="sa-catalog-tag">{product.category?.name || t('Uncategorized')}</span>
                    </td>
                    <td data-label={t('Price')}>
                      <strong className="sa-catalog-price">{formatPrice(product.price, language)}</strong>
                    </td>
                    <td data-label={t('Stock')}>
                      <span className={`sa-catalog-stock ${Number(product.stock_quantity) <= 0 ? 'is-empty' : ''}`}>
                        {Number(product.stock_quantity)}
                      </span>
                    </td>
                    <td data-label={t('Availability')}>
                      <button
                        className={`sa-catalog-status ${product.is_available ? 'is-active' : 'is-warning'}`}
                        type="button"
                        disabled={statusSavingKey === `${product.id}:is_available`}
                        onClick={() => toggleProductStatus(product, 'is_available')}
                        title={t(product.is_available ? 'Mark unavailable' : 'Mark available')}
                      >
                        <i aria-hidden="true" />
                        {t(statusSavingKey === `${product.id}:is_available`
                          ? 'Updating…'
                          : product.is_available ? 'Available' : 'Unavailable')}
                      </button>
                    </td>
                    <td data-label={t('Visibility')}>
                      <button
                        className={`sa-catalog-status ${product.is_visible ? 'is-active' : 'is-inactive'}`}
                        type="button"
                        disabled={statusSavingKey === `${product.id}:is_visible`}
                        onClick={() => toggleProductStatus(product, 'is_visible')}
                        title={t(product.is_visible ? 'Hide from store' : 'Show in store')}
                      >
                        <Icon name={product.is_visible ? 'eye' : 'eyeOff'} size={13} />
                        {t(statusSavingKey === `${product.id}:is_visible`
                          ? 'Updating…'
                          : product.is_visible ? 'Visible' : 'Hidden')}
                      </button>
                    </td>
                    <td data-label={t('Actions')}>
                      <div className="sa-catalog-actions">
                        <button
                          aria-label={t('Edit {name}', { name: product.name })}
                          className="sa-icon-button sa-catalog-action"
                          type="button"
                          title={t('Edit')}
                          onClick={() => openEditProduct(product)}
                        >
                          <Icon name="edit" size={16} />
                        </button>
                        <button
                          aria-label={t('Delete {name}', { name: product.name })}
                          className="sa-icon-button sa-catalog-action is-danger"
                          type="button"
                          title={t('Delete')}
                          onClick={() => {
                            setDeleteError('')
                            setDeleteProductTarget(product)
                          }}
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

      <section className="sa-card sa-table-card" aria-labelledby="product-categories-heading">
        <div className="sa-card-head sa-catalog-card-head">
          <div>
            <h2 id="product-categories-heading">{t('Product categories')}</h2>
            <p>{t('Categories organize the store. A category can only be deleted when no products use it.')}</p>
          </div>
          <button className="sa-secondary-button" type="button" onClick={openCreateCategory}>
            <Icon name="plus" size={16} />
            {t('Add category')}
          </button>
        </div>

        <div className="sa-table-wrap">
          <table className="sa-table sa-users-table sa-catalog-table sa-category-table">
            <thead>
              <tr>
                <th scope="col">{t('Category')}</th>
                <th scope="col">{t('Description')}</th>
                <th scope="col">{t('Products')}</th>
                <th scope="col">{t('Created')}</th>
                <th scope="col"><span className="visually-hidden">{t('Actions')}</span></th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 3 }, (_, index) => (
                  <tr className="sa-table-skeleton-row" key={`category-skeleton-${index}`} aria-hidden="true">
                    <td colSpan="5"><span className="sa-skeleton" /></td>
                  </tr>
                ))
              ) : categories.length === 0 ? (
                <tr>
                  <td colSpan="5">
                    <div className="sa-table-empty">
                      <Icon name="layers" size={27} />
                      <strong>{t('No categories yet')}</strong>
                      <span>{t('Add a category before creating products.')}</span>
                    </div>
                  </td>
                </tr>
              ) : categories.map((category) => (
                <tr key={category.id} className="sa-users-row">
                  <td data-label={t('Category')}>
                    <span className="sa-users-identity">
                      <span className="sa-catalog-avatar is-category">
                        <Icon name="layers" size={17} />
                      </span>
                      <span className="sa-users-identity-copy">
                        <strong>{category.name}</strong>
                      </span>
                    </span>
                  </td>
                  <td data-label={t('Description')} className="sa-catalog-description-cell">
                    {category.description || '—'}
                  </td>
                  <td data-label={t('Products')}>
                    <span className="sa-catalog-count">{category.products_count ?? 0}</span>
                  </td>
                  <td data-label={t('Created')} className="sa-muted-cell">
                    {formatDate(category.created_at, language)}
                  </td>
                  <td data-label={t('Actions')}>
                    <div className="sa-catalog-actions">
                      <button
                        aria-label={t('Edit {name}', { name: category.name })}
                        className="sa-icon-button sa-catalog-action"
                        type="button"
                        title={t('Edit')}
                        onClick={() => openEditCategory(category)}
                      >
                        <Icon name="edit" size={16} />
                      </button>
                      <button
                        aria-label={t('Delete {name}', { name: category.name })}
                        className="sa-icon-button sa-catalog-action is-danger"
                        type="button"
                        title={t(
                          category.products_count > 0
                            ? 'Delete the products in this category first.'
                            : 'Delete'
                        )}
                        disabled={category.products_count > 0}
                        onClick={() => {
                          setDeleteError('')
                          setDeleteCategoryTarget(category)
                        }}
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
      </section>

      {isProductOpen && (
        <div className="lifecycle-dialog-backdrop">
          <section
            ref={productDialogRef}
            tabIndex={-1}
            className="lifecycle-dialog sa-crud-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-form-heading"
          >
            <div className="sa-crud-dialog-head">
              <div>
                <span className="sa-eyebrow">{t(editingProductId ? 'EDIT RECORD' : 'NEW RECORD')}</span>
                <h2 id="product-form-heading">{t(editingProductId ? 'Edit product' : 'Add a new product')}</h2>
                <p>{t('Product information is saved to the DANNA database and shown in the store when visible.')}</p>
              </div>
              <button
                aria-label={t('Close')}
                className="sa-icon-button"
                type="button"
                onClick={closeProductForm}
                disabled={savingProduct}
              >
                <Icon name="x" size={18} />
              </button>
            </div>

            {productFormError && <div className="sa-users-feedback" role="alert">{t(productFormError)}</div>}

            <form className="sa-crud-form" onSubmit={submitProduct}>
              <div className="sa-crud-grid">
                <label className="sa-crud-field sa-crud-field-wide">
                  <span>{t('Product name')} *</span>
                  <input
                    type="text"
                    maxLength={255}
                    required
                    value={productForm.name}
                    onChange={(event) => changeProductField('name', event.target.value)}
                    aria-invalid={Boolean(productErrors.name)}
                  />
                  {productErrors.name && <small className="hospital-field-error">{t(productErrors.name)}</small>}
                </label>

                <label className="sa-crud-field">
                  <span>{t('Category')} *</span>
                  <select
                    required
                    value={productForm.product_category_id}
                    onChange={(event) => changeProductField('product_category_id', event.target.value)}
                    aria-invalid={Boolean(productErrors.product_category_id)}
                  >
                    <option value="">{t('Choose a category')}</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>{category.name}</option>
                    ))}
                  </select>
                  {productErrors.product_category_id && (
                    <small className="hospital-field-error">{t(productErrors.product_category_id)}</small>
                  )}
                </label>

                <label className="sa-crud-field">
                  <span>{t('Price (EGP)')} *</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    max="99999999.99"
                    step="0.01"
                    required
                    value={productForm.price}
                    onChange={(event) => changeProductField('price', event.target.value)}
                    aria-invalid={Boolean(productErrors.price)}
                  />
                  {productErrors.price && <small className="hospital-field-error">{t(productErrors.price)}</small>}
                </label>

                <label className="sa-crud-field">
                  <span>{t('Stock quantity')} *</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    step="1"
                    required
                    value={productForm.stock_quantity}
                    onChange={(event) => changeProductField('stock_quantity', event.target.value)}
                    aria-invalid={Boolean(productErrors.stock_quantity)}
                  />
                  {productErrors.stock_quantity && (
                    <small className="hospital-field-error">{t(productErrors.stock_quantity)}</small>
                  )}
                </label>

                <label className="sa-crud-field sa-crud-field-wide">
                  <span>{t('Product description')}</span>
                  <textarea
                    rows={3}
                    maxLength={5000}
                    value={productForm.description}
                    onChange={(event) => changeProductField('description', event.target.value)}
                    aria-invalid={Boolean(productErrors.description)}
                  />
                  {productErrors.description && <small className="hospital-field-error">{t(productErrors.description)}</small>}
                </label>

                <div className="sa-crud-field sa-crud-field-wide">
                  <span>{t('Product image')}</span>
                  <div className="sa-crud-image">
                    <span className="sa-crud-image-preview is-product">
                      {currentProductImage ? (
                        <img alt={t('Product image preview')} src={currentProductImage} />
                      ) : (
                        <Icon name="package" size={24} />
                      )}
                    </span>
                    <div className="sa-crud-image-controls">
                      <input
                        accept="image/jpeg,image/png,image/webp"
                        id="product-image"
                        ref={productImageInputRef}
                        type="file"
                        onChange={handleProductImageChange}
                      />
                      <span className="sa-crud-hint">{t('Upload a JPEG, PNG, or WebP image up to 2 MB.')}</span>
                      {editingProduct?.image_url && !removeProductImage && !productImage && (
                        <button
                          className="sa-crud-link-button"
                          type="button"
                          onClick={() => {
                            setRemoveProductImage(true)
                            setProductImage(null)
                            if (productImageInputRef.current) productImageInputRef.current.value = ''
                          }}
                        >
                          {t('Remove current image')}
                        </button>
                      )}
                      {removeProductImage && (
                        <span className="sa-crud-hint">{t('The current image will be removed when you save.')}</span>
                      )}
                    </div>
                  </div>
                  {productErrors.image && <small className="hospital-field-error">{t(productErrors.image)}</small>}
                </div>

                <label className="sa-crud-check">
                  <input
                    type="checkbox"
                    checked={productForm.is_available}
                    onChange={(event) => changeProductField('is_available', event.target.checked)}
                  />
                  <span>
                    <strong>{t('Available for purchase')}</strong>
                    <small>{t('Unavailable products remain in the catalog but cannot be purchased.')}</small>
                  </span>
                </label>

                <label className="sa-crud-check">
                  <input
                    type="checkbox"
                    checked={productForm.is_visible}
                    onChange={(event) => changeProductField('is_visible', event.target.checked)}
                  />
                  <span>
                    <strong>{t('Visible in the store')}</strong>
                    <small>{t('Hidden products are kept in the database but removed from the storefront.')}</small>
                  </span>
                </label>
              </div>

              <div className="sa-crud-actions">
                <button className="sa-primary-button" type="submit" disabled={savingProduct}>
                  {t(savingProduct ? 'Saving…' : editingProductId ? 'Save product' : 'Create product')}
                </button>
                <button className="sa-secondary-button" type="button" onClick={closeProductForm} disabled={savingProduct}>
                  {t('Cancel')}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {isCategoryOpen && (
        <div className="lifecycle-dialog-backdrop">
          <section
            ref={categoryDialogRef}
            tabIndex={-1}
            className="lifecycle-dialog sa-crud-dialog sa-crud-dialog-small"
            role="dialog"
            aria-modal="true"
            aria-labelledby="category-form-heading"
          >
            <div className="sa-crud-dialog-head">
              <div>
                <span className="sa-eyebrow">{t(editingCategoryId ? 'EDIT RECORD' : 'NEW RECORD')}</span>
                <h2 id="category-form-heading">{t(editingCategoryId ? 'Edit category' : 'Add category')}</h2>
                <p>{t('Use categories to organize products in the store.')}</p>
              </div>
              <button
                aria-label={t('Close')}
                className="sa-icon-button"
                type="button"
                onClick={closeCategoryForm}
                disabled={savingCategory}
              >
                <Icon name="x" size={18} />
              </button>
            </div>

            {categoryFormError && <div className="sa-users-feedback" role="alert">{t(categoryFormError)}</div>}

            <form className="sa-crud-form" onSubmit={submitCategory}>
              <div className="sa-crud-grid">
                <label className="sa-crud-field sa-crud-field-wide">
                  <span>{t('Category name')} *</span>
                  <input
                    type="text"
                    maxLength={120}
                    required
                    value={categoryForm.name}
                    onChange={(event) => changeCategoryField('name', event.target.value)}
                    aria-invalid={Boolean(categoryErrors.name)}
                  />
                  {categoryErrors.name && <small className="hospital-field-error">{t(categoryErrors.name)}</small>}
                </label>

                <label className="sa-crud-field sa-crud-field-wide">
                  <span>{t('Category description')}</span>
                  <textarea
                    rows={3}
                    maxLength={1000}
                    value={categoryForm.description}
                    onChange={(event) => changeCategoryField('description', event.target.value)}
                    aria-invalid={Boolean(categoryErrors.description)}
                  />
                  {categoryErrors.description && (
                    <small className="hospital-field-error">{t(categoryErrors.description)}</small>
                  )}
                </label>
              </div>

              <div className="sa-crud-actions">
                <button className="sa-primary-button" type="submit" disabled={savingCategory}>
                  {t(savingCategory ? 'Saving…' : editingCategoryId ? 'Save category' : 'Create category')}
                </button>
                <button className="sa-secondary-button" type="button" onClick={closeCategoryForm} disabled={savingCategory}>
                  {t('Cancel')}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {deleteProductTarget && (
        <div className="lifecycle-dialog-backdrop">
          <section
            ref={deleteProductDialogRef}
            tabIndex={-1}
            className="lifecycle-dialog sa-crud-dialog sa-confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-product-heading"
          >
            <span className="sa-confirm-icon" aria-hidden="true"><Icon name="trash" size={24} /></span>
            <h2 id="delete-product-heading">{t('Delete product?')}</h2>
            <p>{t('Are you sure you want to delete {name}? This action cannot be undone.', { name: deleteProductTarget.name })}</p>
            {deleteError && <div className="sa-users-feedback" role="alert">{t(deleteError)}</div>}
            <div className="sa-crud-actions">
              <button className="sa-danger-button" type="button" onClick={confirmDeleteProduct} disabled={deletingProduct}>
                {t(deletingProduct ? 'Deleting…' : 'Delete product')}
              </button>
              <button className="sa-secondary-button" type="button" onClick={closeDeleteProduct} disabled={deletingProduct}>
                {t('Cancel')}
              </button>
            </div>
          </section>
        </div>
      )}

      {deleteCategoryTarget && (
        <div className="lifecycle-dialog-backdrop">
          <section
            ref={deleteCategoryDialogRef}
            tabIndex={-1}
            className="lifecycle-dialog sa-crud-dialog sa-confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-category-heading"
          >
            <span className="sa-confirm-icon" aria-hidden="true"><Icon name="trash" size={24} /></span>
            <h2 id="delete-category-heading">{t('Delete category?')}</h2>
            <p>{t('Are you sure you want to delete {name}? This action cannot be undone.', { name: deleteCategoryTarget.name })}</p>
            {deleteError && <div className="sa-users-feedback" role="alert">{t(deleteError)}</div>}
            <div className="sa-crud-actions">
              <button className="sa-danger-button" type="button" onClick={confirmDeleteCategory} disabled={deletingCategory}>
                {t(deletingCategory ? 'Deleting…' : 'Delete category')}
              </button>
              <button className="sa-secondary-button" type="button" onClick={closeDeleteCategory} disabled={deletingCategory}>
                {t('Cancel')}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}

export default AdminStore
