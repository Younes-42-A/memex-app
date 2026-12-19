export type StoredCourse = {
  code: string
  title: string
  instructor: string
  color: 'blue' | 'purple' | 'green'
}

export type StoredFile = {
  id: string
  name: string
  type: string
  lastModified: number
  size: number
  courseCode: string
  uploadedAt: number
  blob: Blob
}

export type StoredRepository = {
  id: string
  name: string
  description: string
  language: string
  createdAt: number
  coverBlob?: Blob
}

export type StoredRepositoryFile = {
  id: string
  repositoryId: string
  name: string
  type: string
  lastModified: number
  size: number
  addedAt: number
  blob: Blob
}

const databaseName = 'memex-workspace'
const databaseVersion = 3
let databasePromise: Promise<IDBDatabase> | undefined

function openDatabase() {
  if (!('indexedDB' in window)) {
    return Promise.reject(new Error('This browser does not support local file storage.'))
  }

  if (!databasePromise) {
    databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = window.indexedDB.open(databaseName, databaseVersion)

      request.addEventListener('upgradeneeded', () => {
        const database = request.result
        if (!database.objectStoreNames.contains('courses')) {
          database.createObjectStore('courses', { keyPath: 'code' })
        }
        if (!database.objectStoreNames.contains('files')) {
          database.createObjectStore('files', { keyPath: 'id' })
        }
        if (!database.objectStoreNames.contains('repositories')) {
          database.createObjectStore('repositories', { keyPath: 'id' })
        }
        if (!database.objectStoreNames.contains('repositoryFiles')) {
          database.createObjectStore('repositoryFiles', { keyPath: 'id' })
        }
        if (!database.objectStoreNames.contains('notebooks')) {
          database.createObjectStore('notebooks', { keyPath: 'id' })
        }
        if (!database.objectStoreNames.contains('notebookFiles')) {
          database.createObjectStore('notebookFiles', { keyPath: 'id' })
        }
      })

      request.addEventListener('success', () => resolve(request.result))
      request.addEventListener('error', () => reject(request.error ?? new Error('Could not open local storage.')))
      request.addEventListener('blocked', () => reject(new Error('Local storage is blocked by another open Memex tab.')))
    }).catch((error: unknown) => {
      databasePromise = undefined
      throw error
    })
  }

  return databasePromise
}

function transactionComplete(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.addEventListener('complete', () => resolve(), { once: true })
    transaction.addEventListener('abort', () => reject(transaction.error ?? new Error('Local storage transaction was aborted.')), { once: true })
    transaction.addEventListener('error', () => reject(transaction.error ?? new Error('Local storage transaction failed.')), { once: true })
  })
}

export async function loadWorkspace() {
  const database = await openDatabase()
  const transaction = database.transaction(['courses', 'files'], 'readonly')
  const completed = transactionComplete(transaction)
  const coursesRequest = transaction.objectStore('courses').getAll() as IDBRequest<StoredCourse[]>
  const filesRequest = transaction.objectStore('files').getAll() as IDBRequest<StoredFile[]>
  const [results] = await Promise.all([
    Promise.all([
      new Promise<StoredCourse[]>((resolve, reject) => {
        coursesRequest.addEventListener('success', () => resolve(coursesRequest.result), { once: true })
        coursesRequest.addEventListener('error', () => reject(coursesRequest.error), { once: true })
      }),
      new Promise<StoredFile[]>((resolve, reject) => {
        filesRequest.addEventListener('success', () => resolve(filesRequest.result), { once: true })
        filesRequest.addEventListener('error', () => reject(filesRequest.error), { once: true })
      }),
    ]),
    completed,
  ])
  const [courses, files] = results
  return { courses, files }
}

export async function saveCourse(course: StoredCourse) {
  const database = await openDatabase()
  const transaction = database.transaction('courses', 'readwrite')
  const completed = transactionComplete(transaction)
  transaction.objectStore('courses').put(course)
  await completed
}

export async function loadRepositories() {
  const database = await openDatabase()
  const transaction = database.transaction(['repositories', 'repositoryFiles'], 'readonly')
  const completed = transactionComplete(transaction)
  const repositoriesRequest = transaction.objectStore('repositories').getAll() as IDBRequest<StoredRepository[]>
  const filesRequest = transaction.objectStore('repositoryFiles').getAll() as IDBRequest<StoredRepositoryFile[]>
  const [repositories, files] = await Promise.all([
    new Promise<StoredRepository[]>((resolve, reject) => {
      repositoriesRequest.addEventListener('success', () => resolve(repositoriesRequest.result), { once: true })
      repositoriesRequest.addEventListener('error', () => reject(repositoriesRequest.error), { once: true })
    }),
    new Promise<StoredRepositoryFile[]>((resolve, reject) => {
      filesRequest.addEventListener('success', () => resolve(filesRequest.result), { once: true })
      filesRequest.addEventListener('error', () => reject(filesRequest.error), { once: true })
    }),
    completed,
  ])
  return { repositories, files }
}

export async function loadNotebooks() {
  const database = await openDatabase()
  const transaction = database.transaction(['notebooks', 'notebookFiles'], 'readonly')
  const completed = transactionComplete(transaction)
  const repositoriesRequest = transaction.objectStore('notebooks').getAll() as IDBRequest<StoredRepository[]>
  const filesRequest = transaction.objectStore('notebookFiles').getAll() as IDBRequest<StoredRepositoryFile[]>
  const [repositories, files] = await Promise.all([
    new Promise<StoredRepository[]>((resolve, reject) => {
      repositoriesRequest.addEventListener('success', () => resolve(repositoriesRequest.result), { once: true })
      repositoriesRequest.addEventListener('error', () => reject(repositoriesRequest.error), { once: true })
    }),
    new Promise<StoredRepositoryFile[]>((resolve, reject) => {
      filesRequest.addEventListener('success', () => resolve(filesRequest.result), { once: true })
      filesRequest.addEventListener('error', () => reject(filesRequest.error), { once: true })
    }),
    completed,
  ])
  return { repositories, files }
}

export async function saveRepository(repository: StoredRepository) {
  const database = await openDatabase()
  const transaction = database.transaction('repositories', 'readwrite')
  const completed = transactionComplete(transaction)
  transaction.objectStore('repositories').put(repository)
  await completed
}

export async function saveNotebook(repository: StoredRepository) {
  const database = await openDatabase()
  const transaction = database.transaction('notebooks', 'readwrite')
  const completed = transactionComplete(transaction)
  transaction.objectStore('notebooks').put(repository)
  await completed
}

export async function saveRepositoryFiles(files: StoredRepositoryFile[]) {
  const database = await openDatabase()
  const transaction = database.transaction('repositoryFiles', 'readwrite')
  const completed = transactionComplete(transaction)
  const store = transaction.objectStore('repositoryFiles')
  files.forEach((file) => store.put(file))
  await completed
}

export async function saveNotebookFiles(files: StoredRepositoryFile[]) {
  const database = await openDatabase()
  const transaction = database.transaction('notebookFiles', 'readwrite')
  const completed = transactionComplete(transaction)
  const store = transaction.objectStore('notebookFiles')
  files.forEach((file) => store.put(file))
  await completed
}

export async function deleteRepositoryFile(id: string) {
  const database = await openDatabase()
  const transaction = database.transaction('repositoryFiles', 'readwrite')
  const completed = transactionComplete(transaction)
  transaction.objectStore('repositoryFiles').delete(id)
  await completed
}

export async function deleteNotebookFile(id: string) {
  const database = await openDatabase()
  const transaction = database.transaction('notebookFiles', 'readwrite')
  const completed = transactionComplete(transaction)
  transaction.objectStore('notebookFiles').delete(id)
  await completed
}

export async function deleteRepositoryAndFiles(repositoryId: string) {
  const database = await openDatabase()
  const transaction = database.transaction(['repositories', 'repositoryFiles'], 'readwrite')
  const completed = transactionComplete(transaction)
  const repositories = transaction.objectStore('repositories')
  const files = transaction.objectStore('repositoryFiles')
  const filesRequest = files.getAll() as IDBRequest<StoredRepositoryFile[]>

  repositories.delete(repositoryId)
  filesRequest.addEventListener('success', () => {
    filesRequest.result.forEach((file) => {
      if (file.repositoryId === repositoryId) files.delete(file.id)
    })
  }, { once: true })

  await completed
}

export async function deleteNotebookAndFiles(repositoryId: string) {
  const database = await openDatabase()
  const transaction = database.transaction(['notebooks', 'notebookFiles'], 'readwrite')
  const completed = transactionComplete(transaction)
  const repositories = transaction.objectStore('notebooks')
  const files = transaction.objectStore('notebookFiles')
  const filesRequest = files.getAll() as IDBRequest<StoredRepositoryFile[]>

  repositories.delete(repositoryId)
  filesRequest.addEventListener('success', () => {
    filesRequest.result.forEach((file) => {
      if (file.repositoryId === repositoryId) files.delete(file.id)
    })
  }, { once: true })

  await completed
}

export async function saveFiles(files: StoredFile[]) {
  const database = await openDatabase()
  const transaction = database.transaction('files', 'readwrite')
  const completed = transactionComplete(transaction)
  const store = transaction.objectStore('files')
  files.forEach((file) => store.put(file))
  await completed
}

export async function assignFileToCourse(id: string, courseCode: string) {
  const database = await openDatabase()
  const transaction = database.transaction('files', 'readwrite')
  const completed = transactionComplete(transaction)
  const store = transaction.objectStore('files')
  const request = store.get(id) as IDBRequest<StoredFile | undefined>

  request.addEventListener('success', () => {
    if (request.result) store.put({ ...request.result, courseCode })
  }, { once: true })

  await completed
}

export async function deleteFile(id: string) {
  const database = await openDatabase()
  const transaction = database.transaction('files', 'readwrite')
  const completed = transactionComplete(transaction)
  transaction.objectStore('files').delete(id)
  await completed
}

export async function deleteCourseAndUnassignFiles(code: string) {
  const database = await openDatabase()
  const transaction = database.transaction(['courses', 'files'], 'readwrite')
  const completed = transactionComplete(transaction)
  const courses = transaction.objectStore('courses')
  const files = transaction.objectStore('files')
  const request = files.getAll() as IDBRequest<StoredFile[]>

  request.addEventListener('success', () => {
    courses.delete(code)
    request.result.forEach((file) => {
      if (file.courseCode === code) files.put({ ...file, courseCode: '' })
    })
  }, { once: true })

  await completed
}
