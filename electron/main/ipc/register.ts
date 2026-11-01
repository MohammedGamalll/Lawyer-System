import type { IpcMain, BrowserWindow } from 'electron'
import { dialog, shell } from 'electron'
import fs from 'fs'
import { IPC } from '@shared/ipc'
import { handle, ok, fail } from './helpers'
import { getSession, toPublicSession } from './session'
import * as auth from '../services/auth'
import * as users from '../services/users'
import * as settings from '../services/settings'
import * as clients from '../services/clients'
import * as cases from '../services/cases'
import * as hearings from '../services/hearings'
import * as experts from '../services/experts'
import * as people from '../services/people'
import * as schedule from '../services/schedule'
import * as documents from '../services/documents'
import * as legal from '../services/legal'
import * as finance from '../services/finance'
import * as dashboard from '../services/dashboard'
import * as reports from '../services/reports'
import * as importer from '../services/importer'
import * as backup from '../services/backup'
import * as print from '../services/print'
import * as updater from '../services/updater'
import * as demo from '../services/demo'
import * as wipe from '../services/wipe'
import { getInvoice } from '../services/finance'
import { wrapHtml } from '../services/print'
import * as printTemplates from '../services/printTemplates'
import * as lookups from '../services/lookups'
import * as scan from '../services/scan'
import * as dataRepair from '../services/dataRepair'
import { getSyncState, runSyncCycle } from '../sync/service'
import { confirmRemotePassword } from '../sync/authGuard'
import { requestFullPull } from '../sync/pull'
import * as legacyArchive from '../services/archive'

export function registerIpc(ipc: IpcMain, getWin: () => BrowserWindow | null): void {
  const saveExcelBuffer = async (buf: Buffer, defaultName: string) => {
    const win = getWin()
    const save = win
      ? await dialog.showSaveDialog(win, {
          defaultPath: defaultName,
          filters: [{ name: 'Excel', extensions: ['xlsx'] }]
        })
      : await dialog.showSaveDialog({
          defaultPath: defaultName,
          filters: [{ name: 'Excel', extensions: ['xlsx'] }]
        })
    if (save.canceled || !save.filePath) return { canceled: true as const }
    fs.writeFileSync(save.filePath, buf)
    await shell.openPath(save.filePath)
    return { canceled: false as const, file: save.filePath }
  }

  handle(ipc, IPC.auth.login, { auth: false, write: true }, async (event, _u, username, password) => {
    const session = await auth.login(String(username), String(password), event.sender.id, 'Windows Desktop')
    return ok(session)
  })
  handle(ipc, IPC.auth.logout, { write: true }, (event, user) => {
    auth.logout(user, event.sender.id)
    return ok(true)
  })
  handle(ipc, IPC.auth.me, {}, (event) => {
    const user = getSession(event)
    if (!user) return fail('غير مسجل')
    return ok(toPublicSession(user))
  })
  handle(ipc, IPC.auth.changePassword, { write: true }, (event, user, current, next) => {
    auth.changePassword(user!, String(current), String(next), event.sender.id)
    return ok(true)
  })
  handle(ipc, IPC.auth.resetPassword, { permission: 'users.manage', write: true }, (event, user, userId, next) => {
    auth.resetPassword(user!, String(userId), String(next), event.sender.id)
    return ok(true)
  })
  handle(ipc, IPC.auth.confirmRemotePassword, { write: true }, async (_e, user, password) => {
    confirmRemotePassword(user!.id, String(password))
    await runSyncCycle()
    return ok(getSyncState())
  })
  handle(ipc, IPC.auth.usernames, { auth: false }, () => ok(users.listActiveUsernames()))

  handle(ipc, IPC.users.list, { permission: ['users.manage', 'employees.manage', 'tasks.view'] }, (_e, user, q) =>
    ok(users.listUsers(q as never, user))
  )
  handle(ipc, IPC.users.get, { permission: 'users.manage' }, (_e, _u, id) => ok(users.getUser(String(id))))
  handle(ipc, IPC.users.create, { permission: 'users.manage', write: true }, (_e, user, data) => ok(users.createUser(user!, data as never)))
  handle(ipc, IPC.users.update, { permission: 'users.manage', write: true }, (_e, user, id, data) => ok(users.updateUser(user!, String(id), data as never)))
  handle(ipc, IPC.users.remove, { permission: 'users.manage', write: true }, (_e, user, id) => {
    users.removeUser(user!, String(id))
    return ok(true)
  })
  handle(ipc, IPC.users.setPermissions, { permission: 'users.manage', write: true }, (_e, user, id, codes) => {
    users.setUserPermissions(user!, String(id), codes as string[])
    return ok(true)
  })
  handle(ipc, IPC.users.permissions, { permission: ['users.manage', 'employees.manage'] }, () =>
    ok({ roles: users.listRoles(), permissions: users.listPermissions() })
  )
  handle(ipc, IPC.users.roles, { permission: ['users.manage', 'employees.manage'] }, () => ok(users.listRoles()))

  handle(ipc, IPC.settings.get, {}, () => ok(settings.getPublicSettings()))
  handle(ipc, IPC.settings.set, { permission: 'settings.manage', write: true }, (_e, user, values) =>
    ok(settings.setSettings(user!, values as never))
  )
  handle(ipc, IPC.settings.saveLogo, { permission: 'settings.manage', write: true }, (_e, user, file) => {
    const dest = print.saveOfficeLogo(file as { name: string; data: number[] })
    settings.setSettings(user!, { office_logo: dest })
    return ok({ path: dest })
  })

  handle(ipc, IPC.clients.list, { permission: 'clients.view' }, (_e, user, q) => ok(clients.listClients(q as never, user)))
  handle(ipc, IPC.clients.get, { permission: 'clients.view' }, (_e, user, id) => ok(clients.getClient(String(id), user)))
  handle(ipc, IPC.clients.profile, { permission: 'clients.view' }, (_e, user, id) => ok(clients.clientProfile(String(id), user)))
  handle(ipc, IPC.clients.search, { permission: 'clients.view' }, (_e, user, term) => ok(clients.searchClients(String(term), user)))
  handle(ipc, IPC.clients.checkNationalId, { permission: 'clients.view' }, (_e, _u, data, excludeId) =>
    ok(clients.checkClientNationalId(data as never, excludeId ? String(excludeId) : undefined))
  )
  handle(ipc, IPC.clients.copyToOpponent, { permission: ['clients.view', 'opponents.manage'], write: true }, (_e, user, id) =>
    ok(people.copyClientToOpponent(user!, String(id)))
  )
  handle(ipc, IPC.clients.create, { permission: 'clients.create', write: true }, (_e, user, data) => ok(clients.createClient(user!, data as never)))
  handle(ipc, IPC.clients.update, { permission: 'clients.update', write: true }, (_e, user, id, data) => ok(clients.updateClient(user!, String(id), data as never)))
  handle(ipc, IPC.clients.merge, { permission: 'clients.update', write: true }, (_e, user, keepId, dupId) =>
    ok(dataRepair.mergeClientsByChoice(user!, String(keepId), String(dupId)))
  )
  handle(ipc, IPC.clients.remove, { permission: 'clients.delete', write: true }, (_e, user, id) => {
    clients.removeClient(user!, String(id))
    return ok(true)
  })
  handle(ipc, IPC.clients.importTemplate, { permission: 'clients.create' }, async () =>
    ok(await saveExcelBuffer(await importer.buildTemplate('clients'), 'clients-template.xlsx'))
  )
  handle(ipc, IPC.clients.importPreview, { permission: 'clients.create' }, async (_e, _u, buf) =>
    ok(await importer.previewImport('clients', Buffer.from(buf as ArrayBuffer)))
  )
  handle(ipc, IPC.clients.importCommit, { permission: 'clients.create', write: true }, async (_e, user, buf, upd) =>
    ok(await importer.commitImport(user!, 'clients', Buffer.from(buf as ArrayBuffer), Boolean(upd)))
  )
  handle(ipc, IPC.clients.addContact, { permission: 'clients.update', write: true }, (_e, user, clientId, data) =>
    ok(people.addClientContact(user!, String(clientId), data as never))
  )
  handle(ipc, IPC.clients.removeContact, { permission: 'clients.update', write: true }, (_e, _u, id) => {
    people.removeClientContact(String(id))
    return ok(true)
  })

  handle(ipc, IPC.cases.list, { permission: 'cases.view' }, (_e, _u, q) => {
    const raw = (q as { archived?: unknown })?.archived
    const archived: number | 'all' =
      raw === 'all' || raw === -1 || raw === '-1' ? 'all' : Number(raw ?? 0) ? 1 : 0
    return ok(cases.listCases(q as never, archived))
  })
  handle(ipc, IPC.cases.get, { permission: 'cases.view' }, (_e, user, id) => ok(cases.getCase(String(id), user)))
  handle(ipc, IPC.cases.create, { permission: 'cases.create', write: true }, (_e, user, data) => ok(cases.createCase(user!, data as never)))
  handle(ipc, IPC.cases.update, { permission: 'cases.update', write: true }, (_e, user, id, data) => ok(cases.updateCase(user!, String(id), data as never)))
  handle(ipc, IPC.cases.remove, { permission: 'cases.delete', write: true }, (_e, user, id) => {
    documents.deleteCaseDocumentsFromDisk(String(id))
    cases.removeCase(user!, String(id))
    return ok(true)
  })
  handle(ipc, IPC.cases.link, { permission: 'cases.update', write: true }, (_e, user, a, b, t) => {
    cases.linkCases(user!, String(a), String(b), String(t))
    return ok(true)
  })
  handle(ipc, IPC.cases.archive, { permission: 'cases.update', write: true }, (_e, user, id) => {
    cases.archiveCase(user!, String(id), true)
    return ok(true)
  })
  handle(ipc, IPC.cases.restore, { permission: 'archive.view', write: true }, (_e, user, id) => {
    cases.archiveCase(user!, String(id), false)
    return ok(true)
  })
  handle(ipc, IPC.cases.importTemplate, { permission: 'cases.create' }, async () =>
    ok(await saveExcelBuffer(await importer.buildTemplate('cases'), 'cases-template.xlsx'))
  )
  handle(ipc, IPC.cases.importPreview, { permission: 'cases.create' }, async (_e, _u, buf) =>
    ok(await importer.previewImport('cases', Buffer.from(buf as ArrayBuffer)))
  )
  handle(ipc, IPC.cases.importCommit, { permission: 'cases.create', write: true }, async (_e, user, buf, upd) =>
    ok(await importer.commitImport(user!, 'cases', Buffer.from(buf as ArrayBuffer), Boolean(upd)))
  )

  handle(ipc, IPC.cases.checkProgramCode, { permission: ['cases.create', 'cases.update'] }, (_e, _u, code, excludeId) =>
    ok(cases.checkProgramCode(String(code ?? ''), excludeId ? String(excludeId) : undefined))
  )
  handle(ipc, IPC.cases.adjacent, { permission: 'cases.view' }, (_e, _u, id, delta) =>
    ok(cases.getAdjacentCase(String(id), delta))
  )

  handle(ipc, IPC.caseTypes.list, {}, () => ok(cases.listCaseTypes()))
  handle(ipc, IPC.caseTypes.findOrCreate, { permission: ['cases.create', 'cases.update'], write: true }, (_e, user, name) =>
    ok(cases.findOrCreateCaseType(user!, String(name)))
  )
  handle(ipc, IPC.caseTypes.create, { permission: 'settings.manage', write: true }, (_e, user, name) => ok(cases.createCaseType(user!, String(name))))
  handle(ipc, IPC.caseTypes.update, { permission: 'settings.manage', write: true }, (_e, _u, id, data) => {
    cases.updateCaseType(String(id), data as never)
    return ok(true)
  })
  handle(ipc, IPC.caseTypes.remove, { permission: 'settings.manage', write: true }, (_e, _u, id) => {
    cases.removeCaseType(String(id))
    return ok(true)
  })
  handle(ipc, IPC.caseTypes.reorder, { permission: 'settings.manage', write: true }, (_e, _u, id, dir) => {
    cases.reorderCaseType(String(id), dir)
    return ok(true)
  })

  handle(ipc, IPC.hearings.list, { permission: 'hearings.view' }, (_e, user, q) =>
    ok(hearings.listHearings(q as never, user?.id))
  )
  handle(ipc, IPC.hearings.get, { permission: 'hearings.view' }, (_e, _u, id) => ok(hearings.getHearing(String(id))))
  handle(ipc, IPC.hearings.create, { permission: 'hearings.create', write: true }, (_e, user, data) => ok(hearings.createHearing(user!, data as never)))
  handle(ipc, IPC.hearings.update, { permission: 'hearings.update', write: true }, (_e, user, id, data) => ok(hearings.updateHearing(user!, String(id), data as never)))
  handle(ipc, IPC.hearings.postpone, { permission: 'hearings.update', write: true }, (_e, user, id, date, time, reason) =>
    ok(hearings.postponeHearing(user!, String(id), String(date), time ? String(time) : undefined, reason ? String(reason) : undefined))
  )
  handle(ipc, IPC.hearings.complete, { permission: 'hearings.update', write: true }, (_e, user, id, notificationId) =>
    ok(hearings.completeHearing(user!, String(id), notificationId != null && notificationId !== '' ? String(notificationId) : undefined))
  )
  handle(ipc, IPC.hearings.remove, { permission: 'hearings.delete', write: true }, (_e, user, id) => {
    hearings.removeHearing(user!, String(id))
    return ok(true)
  })

  handle(ipc, IPC.experts.list, { permission: 'hearings.view' }, (_e, _u, q) => ok(experts.listExpertHearings(q as never)))
  handle(ipc, IPC.experts.get, { permission: 'hearings.view' }, (_e, _u, id) => ok(experts.getExpertHearing(String(id))))
  handle(ipc, IPC.experts.create, { permission: 'hearings.create', write: true }, (_e, user, data) =>
    ok(experts.createExpertHearing(user!, data as never))
  )
  handle(ipc, IPC.experts.update, { permission: 'hearings.update', write: true }, (_e, user, id, data) =>
    ok(experts.updateExpertHearing(user!, String(id), data as never))
  )
  handle(ipc, IPC.experts.remove, { permission: 'hearings.delete', write: true }, (_e, user, id) => {
    experts.removeExpertHearing(user!, String(id))
    return ok(true)
  })

  handle(ipc, IPC.dashboard.stats, {}, (_e, user) => ok(dashboard.dashboardStats(user)))

  handle(ipc, IPC.lawyers.list, { permission: 'lawyers.view' }, (_e, _u, q) => ok(people.listLawyers(q as never)))
  handle(ipc, IPC.lawyers.get, { permission: 'lawyers.view' }, (_e, _u, id) => ok(people.getLawyer(String(id))))
  handle(ipc, IPC.lawyers.create, { permission: 'users.manage', write: true }, (_e, user, data) => ok(people.createLawyer(user!, data as never)))
  handle(ipc, IPC.lawyers.update, { permission: 'users.manage', write: true }, (_e, user, id, data) => ok(people.updateLawyer(user!, String(id), data as never)))
  handle(ipc, IPC.lawyers.remove, { permission: 'users.manage', write: true }, (_e, user, id) => {
    people.removeLawyer(user!, String(id))
    return ok(true)
  })
  handle(ipc, IPC.lawyers.reorder, { permission: 'users.manage', write: true }, (_e, _u, id, direction) =>
    ok(people.reorderLawyer(String(id), direction === 'down' ? 'down' : 'up'))
  )
  handle(ipc, IPC.lawyers.dashboard, { permission: 'lawyers.view' }, (_e, _u, id) => ok(people.getLawyer(String(id))))
  handle(ipc, IPC.lawyers.saveStaff, { permission: ['users.manage', 'employees.manage'], write: true }, (_e, user, data) =>
    ok(people.saveStaff(user!, data as never))
  )
  handle(ipc, IPC.lawyers.savePhoto, { permission: 'users.manage', write: true }, (_e, user, lawyerId, file) => {
    const f = file as { name: string; data: number[] }
    if (!f?.data) throw new Error('لم يتم اختيار صورة')
    return ok(people.setLawyerPhoto(user!, String(lawyerId), f))
  })

  handle(ipc, IPC.employees.list, { permission: 'employees.view' }, (_e, _u, q) => ok(people.listEmployees(q as never)))
  handle(ipc, IPC.employees.get, { permission: 'employees.view' }, (_e, _u, id) => ok(people.getEmployee(String(id))))
  handle(ipc, IPC.employees.staff, { permission: ['employees.view', 'lawyers.view', 'users.manage', 'employees.manage'] }, (_e, _u, opts) =>
    ok(people.getStaff((opts as { employeeId?: string; lawyerId?: string; userId?: string }) || {}))
  )
  handle(ipc, IPC.employees.savePhoto, { permission: 'employees.manage', write: true }, (_e, user, ids, file) => {
    const f = file as { name: string; data: number[] }
    if (!f?.data) throw new Error('لم يتم اختيار صورة')
    return ok(people.setStaffPhoto(user!, (ids as { employeeId?: string; lawyerId?: string }) || {}, f))
  })
  handle(ipc, IPC.employees.create, { permission: 'employees.manage', write: true }, (_e, user, data) => ok(people.createEmployee(user!, data as never)))
  handle(ipc, IPC.employees.update, { permission: 'employees.manage', write: true }, (_e, user, id, data) => ok(people.updateEmployee(user!, String(id), data as never)))
  handle(ipc, IPC.employees.remove, { permission: 'employees.manage', write: true }, (_e, user, id) => {
    people.removeEmployee(user!, String(id))
    return ok(true)
  })
  handle(ipc, IPC.employees.attendance, { permission: 'employees.manage', write: true }, (_e, user, data) => ok(people.addAttendance(user!, data as never)))
  handle(ipc, IPC.employees.leave, { permission: 'employees.manage', write: true }, (_e, user, data) => ok(people.addLeave(user!, data as never)))

  handle(ipc, IPC.opponents.list, { permission: 'opponents.view' }, (_e, user, q) => ok(people.listOpponents(q as never, user)))
  handle(ipc, IPC.opponents.get, { permission: 'opponents.view' }, (_e, user, id) => ok(people.getOpponent(String(id), user)))
  handle(ipc, IPC.opponents.create, { permission: 'opponents.manage', write: true }, (_e, user, data) => ok(people.createOpponent(user!, data as never)))
  handle(ipc, IPC.opponents.update, { permission: 'opponents.manage', write: true }, (_e, user, id, data) => ok(people.updateOpponent(user!, String(id), data as never)))
  handle(ipc, IPC.opponents.remove, { permission: 'opponents.manage', write: true }, (_e, user, id) => {
    people.removeOpponent(user!, String(id))
    return ok(true)
  })
  handle(ipc, IPC.opponents.linkCase, { permission: 'opponents.manage', write: true }, (_e, user, opponentId, caseId) =>
    ok(people.linkOpponentToCase(user!, String(opponentId), String(caseId)))
  )
  handle(ipc, IPC.opponents.checkNationalId, { permission: 'opponents.view' }, (_e, _u, data, excludeId) =>
    ok(people.checkOpponentNationalId(data as never, excludeId ? String(excludeId) : undefined))
  )
  handle(ipc, IPC.opponents.copyToClient, { permission: ['opponents.view', 'clients.create'], write: true }, (_e, user, id) =>
    ok(people.copyOpponentToClient(user!, String(id)))
  )

  handle(ipc, IPC.tasks.list, { permission: 'tasks.view' }, (_e, user, q) => ok(schedule.listTasks(q as never, user?.id)))
  handle(ipc, IPC.tasks.get, { permission: 'tasks.view' }, (_e, _u, id) => ok(schedule.getTask(String(id))))
  handle(ipc, IPC.tasks.create, { permission: 'tasks.manage', write: true }, (_e, user, data) => ok(schedule.createTask(user!, data as never)))
  handle(ipc, IPC.tasks.update, { permission: 'tasks.manage', write: true }, (_e, user, id, data) => ok(schedule.updateTask(user!, String(id), data as never)))
  handle(ipc, IPC.tasks.remove, { permission: 'tasks.manage', write: true }, (_e, user, id) => {
    schedule.removeTask(user!, String(id))
    return ok(true)
  })

  handle(ipc, IPC.reminders.list, { permission: 'reminders.view' }, (_e, _u, q) => ok(schedule.listReminders(q as never)))
  handle(ipc, IPC.reminders.get, { permission: 'reminders.view' }, (_e, _u, id) => ok(schedule.getReminder(String(id))))
  handle(ipc, IPC.reminders.create, { permission: 'reminders.view', write: true }, (_e, user, data) => ok(schedule.createReminderRecord(user!, data as never)))
  handle(ipc, IPC.reminders.update, { permission: 'reminders.view', write: true }, (_e, user, id, data) => ok(schedule.updateReminder(user!, String(id), data as never)))
  handle(ipc, IPC.reminders.dismiss, { permission: 'reminders.view', write: true }, (_e, _u, id) => {
    schedule.dismissReminder(String(id))
    return ok(true)
  })
  handle(ipc, IPC.reminders.remove, { permission: 'reminders.view', write: true }, (_e, user, id) => {
    schedule.removeReminder(user!, String(id))
    return ok(true)
  })

  handle(ipc, IPC.appointments.list, { permission: 'appointments.view' }, (_e, _u, q) => ok(schedule.listAppointments(q as never)))
  handle(ipc, IPC.appointments.get, { permission: 'appointments.view' }, (_e, _u, id) => ok(schedule.getAppointment(String(id))))
  handle(ipc, IPC.appointments.create, { permission: 'appointments.manage', write: true }, (_e, user, data) => ok(schedule.createAppointment(user!, data as never)))
  handle(ipc, IPC.appointments.update, { permission: 'appointments.manage', write: true }, (_e, user, id, data) => ok(schedule.updateAppointment(user!, String(id), data as never)))
  handle(ipc, IPC.appointments.remove, { permission: 'appointments.manage', write: true }, (_e, user, id) => {
    schedule.removeAppointment(user!, String(id))
    return ok(true)
  })

  handle(ipc, IPC.calendar.events, { permission: 'calendar.view' }, (_e, _u, from, to) => ok(schedule.calendarEvents(String(from), String(to))))
  handle(ipc, IPC.calendar.move, { permission: ['hearings.update', 'tasks.manage', 'appointments.manage'], write: true }, (_e, _u, kind, id, date, time) => {
    schedule.moveCalendarEvent(String(kind), String(id), String(date), time as string)
    return ok(true)
  })

  handle(ipc, IPC.notifications.list, {}, (_e, user) => ok(schedule.listNotifications(user!.id)))
  handle(ipc, IPC.notifications.read, { write: true }, (_e, _u, id, isRead) => {
    schedule.markNotificationRead(String(id), isRead !== false)
    return ok(true)
  })
  handle(ipc, IPC.notifications.readAll, { write: true }, (_e, user) => {
    schedule.markAllNotificationsRead(user!.id)
    return ok(true)
  })

  handle(ipc, IPC.documents.list, { permission: 'documents.view' }, (_e, _u, q) => ok(documents.listDocuments(q as never)))
  handle(ipc, IPC.documents.upload, { permission: 'documents.upload', write: true }, async (_e, user, meta, file) => {
    const toBuf = (d: unknown) => {
      if (Buffer.isBuffer(d)) return d
      if (d instanceof Uint8Array) return Buffer.from(d)
      if (Array.isArray(d)) return Buffer.from(d as number[])
      if (d && typeof d === 'object' && Array.isArray((d as { data?: number[] }).data)) {
        return Buffer.from((d as { data: number[] }).data)
      }
      return Buffer.from([])
    }
    const f = file as { name?: string; data?: unknown; mime?: string; pages?: { name: string; data: unknown; mime?: string }[]; save_format?: string }
    const pages = f?.pages?.length
      ? f.pages.map((p) => ({ name: p.name, data: toBuf(p.data), mime: p.mime }))
      : [{ name: String(f.name || 'file'), data: toBuf(f.data), mime: f.mime }]
    return ok(
      await documents.uploadDocument(user!, { ...(meta as Record<string, unknown>), save_format: f.save_format || (meta as { save_format?: string })?.save_format }, { pages })
    )
  })
  handle(ipc, IPC.documents.update, { permission: 'documents.upload', write: true }, (_e, user, id, data, file) => {
    const f = file as { name: string; data: number[]; mime?: string } | undefined
    return ok(
      documents.updateDocument(
        user!,
        String(id),
        data as never,
        f ? { name: f.name, data: Buffer.from(f.data), mime: f.mime } : undefined
      )
    )
  })
  handle(ipc, IPC.documents.remove, { permission: 'documents.delete', write: true }, (_e, user, id) => {
    documents.removeDocument(user!, String(id))
    return ok(true)
  })
  handle(ipc, IPC.documents.open, { permission: 'documents.view' }, async (_e, _u, id) => ok(await documents.openDocument(String(id))))
  handle(ipc, IPC.documents.versions, { permission: 'documents.view' }, (_e, _u, id) => ok(documents.documentVersions(String(id))))
  handle(ipc, IPC.documents.rename, { permission: 'documents.upload', write: true }, (_e, user, id, title) =>
    ok(documents.renameDocument(user!, String(id), String(title)))
  )
  handle(ipc, IPC.documents.move, { permission: 'documents.upload', write: true }, (_e, user, id, data) =>
    ok(documents.moveDocument(user!, String(id), data as never))
  )
  handle(ipc, IPC.documents.download, { permission: 'documents.view' }, (_e, _u, id, versionId) =>
    ok(documents.downloadDocument(String(id), versionId ? String(versionId) : undefined))
  )
  handle(ipc, IPC.documents.preview, { permission: 'documents.view' }, (_e, _u, id) =>
    ok(documents.previewDocument(String(id)))
  )

  handle(ipc, IPC.poa.list, { permission: 'poa.view' }, (_e, _u, q) => ok(legal.listPoa(q as never)))
  handle(ipc, IPC.poa.create, { permission: 'poa.manage', write: true }, (_e, user, data) => ok(legal.createPoa(user!, data as never)))
  handle(ipc, IPC.poa.update, { permission: 'poa.manage', write: true }, (_e, user, id, data) => ok(legal.updatePoa(user!, String(id), data as never)))
  handle(ipc, IPC.poa.remove, { permission: 'poa.manage', write: true }, (_e, user, id) => {
    legal.removePoa(user!, String(id))
    return ok(true)
  })

  handle(ipc, IPC.contracts.list, { permission: 'contracts.view' }, (_e, _u, q) => ok(legal.listContracts(q as never)))
  handle(ipc, IPC.contracts.create, { permission: 'contracts.manage', write: true }, (_e, user, data) => ok(legal.createContract(user!, data as never)))
  handle(ipc, IPC.contracts.update, { permission: 'contracts.manage', write: true }, (_e, user, id, data) => ok(legal.updateContract(user!, String(id), data as never)))
  handle(ipc, IPC.contracts.remove, { permission: 'contracts.manage', write: true }, (_e, user, id) => {
    legal.removeContract(user!, String(id))
    return ok(true)
  })

  handle(ipc, IPC.consultations.list, { permission: 'consultations.view' }, (_e, _u, q) => ok(legal.listConsultations(q as never)))
  handle(ipc, IPC.consultations.create, { permission: 'consultations.manage', write: true }, (_e, user, data) => ok(legal.createConsultation(user!, data as never)))
  handle(ipc, IPC.consultations.update, { permission: 'consultations.manage', write: true }, (_e, user, id, data) => ok(legal.updateConsultation(user!, String(id), data as never)))
  handle(ipc, IPC.consultations.remove, { permission: 'consultations.manage', write: true }, (_e, user, id) => {
    legal.removeConsultation(user!, String(id))
    return ok(true)
  })

  handle(ipc, IPC.correspondence.list, { permission: 'correspondence.view' }, (_e, _u, q) => ok(legal.listCorrespondence(q as never)))
  handle(ipc, IPC.correspondence.create, { permission: 'correspondence.manage', write: true }, (_e, user, data) => ok(legal.createCorrespondence(user!, data as never)))
  handle(ipc, IPC.correspondence.update, { permission: 'correspondence.manage', write: true }, (_e, user, id, data) => ok(legal.updateCorrespondence(user!, String(id), data as never)))
  handle(ipc, IPC.correspondence.remove, { permission: 'correspondence.manage', write: true }, (_e, user, id) => {
    legal.removeCorrespondence(user!, String(id))
    return ok(true)
  })

  handle(ipc, IPC.payments.list, { permission: ['accounts.view', 'accounts.payment'] }, (_e, _u, q) => ok(finance.listPayments(q as never)))
  handle(ipc, IPC.payments.balance, { permission: ['accounts.view', 'accounts.payment'] }, (_e, _u, clientId, caseId) =>
    ok(finance.paymentBalance(clientId ? String(clientId) : undefined, caseId ? String(caseId) : undefined))
  )
  handle(ipc, IPC.payments.create, { permission: 'accounts.payment', write: true }, (_e, user, data) => ok(finance.createPayment(user!, data as never)))
  handle(ipc, IPC.payments.remove, { permission: 'accounts.payment', write: true }, (_e, user, id) => {
    finance.removePayment(user!, String(id))
    return ok(true)
  })
  handle(ipc, IPC.dues.list, { permission: 'cases.finance' }, (_e, _u, caseId) => ok(finance.listCaseDues(String(caseId))))
  handle(ipc, IPC.dues.create, { permission: 'cases.finance', write: true }, (_e, user, data) => ok(finance.createCaseDue(user!, data as never)))
  handle(ipc, IPC.dues.remove, { permission: 'cases.finance', write: true }, (_e, user, id) => {
    finance.removeCaseDue(user!, String(id))
    return ok(true)
  })
  handle(ipc, IPC.expenses.list, { permission: ['accounts.view', 'accounts.expense'] }, (_e, _u, q) => ok(finance.listExpenses(q as never)))
  handle(ipc, IPC.expenses.create, { permission: 'accounts.expense', write: true }, (_e, user, data) => ok(finance.createExpense(user!, data as never)))
  handle(ipc, IPC.expenses.remove, { permission: 'accounts.expense', write: true }, (_e, user, id) => {
    finance.removeExpense(user!, String(id))
    return ok(true)
  })
  handle(ipc, IPC.expenses.categories, { permission: ['accounts.view', 'accounts.expense'] }, () => ok(finance.expenseCategories()))
  handle(ipc, IPC.expenses.staff, { permission: 'accounts.expense' }, () => ok(people.listPayrollEmployees()))

  handle(ipc, IPC.invoices.list, { permission: 'invoices.view' }, (_e, _u, q) => ok(finance.listInvoices(q as never)))
  handle(ipc, IPC.invoices.get, { permission: 'invoices.view' }, (_e, _u, id) => ok(finance.getInvoice(String(id))))
  handle(ipc, IPC.invoices.create, { permission: 'invoices.manage', write: true }, (_e, user, data) => ok(finance.createInvoice(user!, data as never)))
  handle(ipc, IPC.invoices.update, { permission: 'invoices.manage', write: true }, (_e, user, id, data) => ok(finance.updateInvoice(user!, String(id), data as never)))
  handle(ipc, IPC.invoices.remove, { permission: 'invoices.manage', write: true }, (_e, user, id) => {
    finance.removeInvoice(user!, String(id))
    return ok(true)
  })

  handle(ipc, IPC.cashbox.list, { permission: 'cashbox.view' }, () => ok(finance.listCashboxes()))
  handle(ipc, IPC.cashbox.create, { permission: 'settings.manage', write: true }, (_e, user, data) => ok(finance.createCashbox(user!, data as never)))
  handle(ipc, IPC.cashbox.update, { permission: 'settings.manage', write: true }, (_e, _u, id, data) => ok(finance.updateCashbox(String(id), data as never)))
  handle(ipc, IPC.cashbox.transactions, { permission: 'cashbox.view' }, (_e, _u, id, q) => ok(finance.cashboxTransactions(String(id), q as never)))
  handle(ipc, IPC.cashbox.move, { permission: 'accounts.payment', write: true }, (_e, user, data) => ok(finance.moveCash(user!, data as never)))

  handle(ipc, IPC.reports.run, { permission: 'reports.view' }, (_e, _u, q) => ok(reports.runReport(q as never)))
  handle(ipc, IPC.reports.export, { permission: 'reports.view' }, async (_e, _u, q, format) => {
    const ext = format === 'csv' ? 'csv' : 'xlsx'
    const buf = await reports.exportReport(q as never, format as 'xlsx' | 'csv')
    const win = getWin()
    const save = win
      ? await dialog.showSaveDialog(win, {
          defaultPath: `report-${(q as { type?: string }).type || 'data'}.${ext}`,
          filters: [{ name: ext.toUpperCase(), extensions: [ext] }]
        })
      : await dialog.showSaveDialog({
          defaultPath: `report-${(q as { type?: string }).type || 'data'}.${ext}`,
          filters: [{ name: ext.toUpperCase(), extensions: [ext] }]
        })
    if (save.canceled || !save.filePath) return ok({ canceled: true })
    fs.writeFileSync(save.filePath, buf)
    await shell.openPath(save.filePath)
    return ok({ canceled: false, file: save.filePath })
  })
  handle(ipc, IPC.search.global, {}, (_e, user, term) => ok(reports.globalSearch(String(term), user)))
  handle(ipc, IPC.search.advanced, { permission: 'cases.view' }, (_e, _u, f) => ok(reports.advancedSearch(f as never)))
  handle(ipc, IPC.search.legacy, { permission: 'archive.view' }, (_e, _u, term) => ok(reports.searchLegacyArchive(String(term))))
  handle(ipc, IPC.archive.getTabs, { permission: 'archive.view' }, () => ok(legacyArchive.listArchiveTables()))
  handle(ipc, IPC.archive.getTableData, { permission: 'archive.view' }, (_e, _u, tableName, page, limit, q) =>
    ok(legacyArchive.getArchiveTableData(String(tableName || ''), Number(page) || 1, Number(limit) || 100, String(q || '')))
  )
  handle(ipc, IPC.lookups.list, {}, (_e, _u, kind) => ok(lookups.listLookups(String(kind))))
  handle(ipc, IPC.lookups.remember, { write: true }, (_e, _u, kind, value) => {
    lookups.rememberLookup(String(kind), value)
    return ok(true)
  })
  handle(ipc, IPC.lookups.remove, { write: true }, (_e, _u, kind, value) => {
    lookups.removeLookup(String(kind), value)
    return ok(true)
  })
  handle(ipc, IPC.lookups.update, { permission: 'settings.manage', write: true }, (_e, _u, kind, from, to) => {
    lookups.updateLookup(String(kind), from, to)
    return ok(true)
  })
  handle(ipc, IPC.lookups.reorder, { write: true }, (_e, _u, kind, value, dir) => {
    lookups.reorderLookup(String(kind), value, dir)
    return ok(true)
  })
  handle(ipc, IPC.audit.list, { permission: 'audit.view' }, (_e, _u, q) => ok(reports.listAudit(q as never)))
  handle(ipc, IPC.audit.remove, { permission: 'audit.delete', write: true }, (_e, _user, ids) => {
    const list = Array.isArray(ids) ? (ids as string[]) : [String(ids)]
    reports.deleteAudit(list)
    return ok(true)
  })

  handle(ipc, IPC.backup.create, { permission: 'backup.manage', write: true }, (_e, user, dir) => ok(backup.createBackup(user!, dir as string)))
  handle(ipc, IPC.backup.createToDir, { permission: 'backup.manage', write: true }, async (_e, user) => {
    const win = getWin()
    const res = win
      ? await dialog.showOpenDialog(win, { properties: ['openDirectory'] })
      : await dialog.showOpenDialog({ properties: ['openDirectory'] })
    if (res.canceled || !res.filePaths[0]) return ok({ canceled: true })
    return ok({ ...backup.createBackup(user!, res.filePaths[0]), canceled: false })
  })
  handle(ipc, IPC.backup.list, { permission: 'backup.manage' }, (_e, _u, dir) => ok(backup.listBackups(dir as string)))
  handle(ipc, IPC.backup.restore, { permission: 'backup.manage', write: true }, (_e, user, file) => ok(backup.restoreBackup(user!, String(file))))
  handle(ipc, IPC.backup.restoreFromFile, { permission: 'backup.manage', write: true }, async (_e, user) => {
    const win = getWin()
    const opts = {
      properties: ['openFile'] as Array<'openFile'>,
      filters: [
        { name: 'Backup', extensions: ['lobak', 'db'] },
        { name: 'All', extensions: ['*'] }
      ]
    }
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    if (res.canceled || !res.filePaths[0]) return ok({ canceled: true })
    return ok({ ...backup.restoreBackup(user!, res.filePaths[0]), canceled: false })
  })
  handle(ipc, IPC.backup.schedule, { permission: 'backup.manage', write: true }, (_e, user, sch, dir) =>
    ok(backup.setBackupSchedule(user!, String(sch), String(dir)))
  )

  handle(ipc, IPC.files.gc, { permission: 'settings.manage', write: true }, (_e, user) => ok(documents.garbageCollectOrphans(user)))
  handle(ipc, IPC.files.pick, {}, async () => {
    const win = getWin()
    const res = win
      ? await dialog.showOpenDialog(win, { properties: ['openFile'] })
      : await dialog.showOpenDialog({ properties: ['openFile'] })
    if (res.canceled || !res.filePaths[0]) return fail('تم الإلغاء')
    const p = res.filePaths[0]
    const buf = fs.readFileSync(p)
    return ok({ name: p.split(/[/\\]/).pop(), data: Array.from(buf), mime: '' })
  })
  handle(ipc, IPC.files.scan, {}, async () => ok(await scan.acquireScan()))
  handle(ipc, IPC.files.openUrl, {}, async (_e, _u, url) => {
    const s = String(url || '')
    if (!/^(https?:|mailto:)/i.test(s)) return fail('رابط غير صالح')
    await shell.openExternal(s)
    return ok(true)
  })

  handle(ipc, IPC.print.printers, {}, async () => ok(await print.listPrinters(getWin())))
  handle(ipc, IPC.print.pdf, {}, async (_e, _u, kind, title, body, name) => {
    const html = wrapHtml(String(title), String(body), kind as print.PrintKind)
    return ok(await print.savePdf(html, kind as print.PrintKind, String(name || 'doc.pdf'), getWin()))
  })
  handle(ipc, IPC.print.html, {}, (_e, _u, kind, title, body, layout) => {
    const layoutName = layout ? String(layout) : undefined
    return ok(wrapHtml(String(title), String(body), kind as print.PrintKind, layoutName))
  })
  handle(ipc, IPC.print.print, {}, async (_e, _u, kind, title, body, layout) => {
    const layoutName = layout ? String(layout) : undefined
    const html = wrapHtml(String(title), String(body), kind as print.PrintKind, layoutName)
    await print.printHtml(html, kind as print.PrintKind, getWin(), undefined, layoutName === 'landscape')
    return ok(true)
  })
  handle(ipc, IPC.print.manual, {}, async () => ok(await print.saveManualPdf(getWin())))
  handle(ipc, IPC.print.backupGuide, {}, async () => ok(await print.saveBackupGuidePdf(getWin())))
  handle(ipc, IPC.print.preview, { permission: 'invoices.view' }, (_e, _u, invoiceId) => {
    const data = getInvoice(String(invoiceId))
    const inv = data.invoice as { invoice_number: string; client_name: string; total: number; invoice_date: string }
    const items = data.items as { description: string; quantity: number; unit_price: number; total: number }[]
    const rows = items
      .map((i) => `<tr><td>${i.description}</td><td>${i.quantity}</td><td>${i.unit_price}</td><td>${i.total}</td></tr>`)
      .join('')
    const body = `<p>رقم الفاتورة: <b>${inv.invoice_number}</b> — العميل: ${inv.client_name} — التاريخ: ${inv.invoice_date}</p>
      <table><thead><tr><th>البيان</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="total">الإجمالي: ${inv.total}</p>`
    return ok({ title: 'فاتورة', body, kind: 'invoice' })
  })
  handle(ipc, IPC.print.receipt, { permission: 'accounts.view' }, (_e, _u, paymentId) =>
    ok(finance.receiptPrintPayload(String(paymentId)))
  )
  handle(ipc, IPC.print.voucher, { permission: 'accounts.view' }, (_e, _u, expenseId) =>
    ok(finance.voucherPrintPayload(String(expenseId)))
  )

  handle(ipc, IPC.printTemplates.list, { permission: ['settings.manage', 'cases.view', 'clients.view'] }, () =>
    ok(printTemplates.listPrintTemplates())
  )
  handle(ipc, IPC.printTemplates.get, { permission: ['settings.manage', 'cases.view', 'clients.view'] }, (_e, _u, id) =>
    ok(printTemplates.getPrintTemplate(String(id)))
  )
  handle(ipc, IPC.printTemplates.fields, { permission: ['settings.manage', 'cases.view'] }, () =>
    ok(printTemplates.printFieldCatalog())
  )
  handle(ipc, IPC.printTemplates.context, { permission: ['settings.manage', 'cases.view', 'clients.view'] }, (_e, user, opts) =>
    ok(
      printTemplates.buildPrintContext({
        ...((opts as { caseId?: string; clientId?: string }) || {}),
        actor: user
      })
    )
  )
  handle(ipc, IPC.printTemplates.create, { permission: 'settings.manage', write: true }, (_e, user, data) =>
    ok(printTemplates.createPrintTemplate(user!, data as never))
  )
  handle(ipc, IPC.printTemplates.update, { permission: 'settings.manage', write: true }, (_e, user, id, data) =>
    ok(printTemplates.updatePrintTemplate(user!, String(id), data as never))
  )
  handle(ipc, IPC.printTemplates.remove, { permission: 'settings.manage', write: true }, (_e, user, id) => {
    printTemplates.removePrintTemplate(user!, String(id))
    return ok(true)
  })
  handle(ipc, IPC.printTemplates.print, { permission: ['settings.manage', 'cases.view', 'clients.view'] }, async (_e, user, id, opts) => {
    await printTemplates.printTemplate(
      String(id),
      { ...((opts as { caseId?: string; clientId?: string }) || {}), actor: user },
      getWin()
    )
    return ok(true)
  })
  handle(ipc, IPC.printTemplates.printLayout, { permission: ['settings.manage', 'cases.view', 'clients.view'] }, async (_e, user, layout, opts) => {
    await printTemplates.printLayout(
      layout,
      { ...((opts as { caseId?: string; clientId?: string }) || {}), actor: user },
      getWin()
    )
    return ok(true)
  })

  handle(ipc, IPC.updater.check, { auth: false }, async () => ok(await updater.checkUpdates()))
  handle(ipc, IPC.updater.version, { auth: false }, () => ok(updater.appVersion()))
  handle(ipc, IPC.updater.install, { auth: false }, () => ok(updater.installUpdate()))
  handle(ipc, IPC.demo.seed, { permission: 'settings.manage' }, async (_e, user, mode) => {
    if (String(mode || '') === 'wipe') return ok(await wipe.wipeBusinessDataEverywhere(user!))
    if (String(mode || '') === 'trial') {
      await wipe.wipeBusinessDataEverywhere(user!)
      demo.seedDemoData()
      return ok({ ok: true, sync: 'enabled' })
    }
    return ok(demo.seedDemoData())
  })
  handle(ipc, IPC.demo.wipe, { permission: 'settings.manage' }, async (_e, user) =>
    ok(await wipe.wipeBusinessDataEverywhere(user!))
  )
  handle(ipc, IPC.dataRepair.audit, { permission: 'settings.manage' }, () => ok(dataRepair.auditOfficeData()))
  handle(ipc, IPC.dataRepair.relink, { permission: 'settings.manage', write: true }, (_e, user, apply) => {
    if (apply) backup.createBackup(user!)
    const relink = dataRepair.relinkOrphanHearings(Boolean(apply))
    const parties = dataRepair.normalizePrimaryCaseClients(Boolean(apply))
    return ok({ relink, parties })
  })
  handle(ipc, IPC.dataRepair.mergeClients, { permission: 'clients.update', write: true }, (_e, user, keepId, dupId) =>
    ok(dataRepair.mergeClientsByChoice(user!, String(keepId), String(dupId)))
  )
  handle(ipc, IPC.dataRepair.normalizeParties, { permission: 'settings.manage', write: true }, (_e, _u, apply) =>
    ok(dataRepair.normalizePrimaryCaseClients(Boolean(apply)))
  )

  handle(ipc, IPC.sync.status, {}, () => ok(getSyncState()))
  handle(ipc, IPC.sync.now, { permission: 'settings.manage' }, async () => {
    await runSyncCycle()
    return ok(getSyncState())
  })
  handle(ipc, IPC.sync.requestFullPull, { permission: 'settings.manage' }, async () => {
    requestFullPull()
    void runSyncCycle()
    return ok(getSyncState())
  })
}
