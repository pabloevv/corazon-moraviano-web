import { describe, expect, it } from 'vitest';
import { availableGuideSteps, shouldOfferWalkthrough, type SectionGuide } from './walkthrough';
import { adminSectionGuides, buildAdminGuideSteps } from '../pages/Admin';
import { sections } from './config';
import { scheduleImportGuide } from './ScheduleImport';
import { canAdvanceImportTour } from './ImportWalkthrough';
import { placeWalkthroughBubble } from './WalkthroughBubble';

describe('dynamic Spanish admin guides', () => {
  it('offers onboarding once per account with local fallback, while treating each user separately', () => {
    expect(shouldOfferWalkthrough('new-user', {}, () => false)).toBe(true);
    expect(shouldOfferWalkthrough('returning-user', { admin_walkthrough_v1: true }, () => false)).toBe(false);
    expect(shouldOfferWalkthrough('local-user', {}, id => id === 'local-user')).toBe(false);
    expect(shouldOfferWalkthrough('another-user', {}, id => id === 'local-user')).toBe(true);
  });
  it('omits missing/inactive guides and inactive sections', () => {
    expect(availableGuideSteps([undefined, { id: 'hidden', title: '', description: '', actions: [], active: false }])).toEqual([]);
    const pages = sections.filter(section => ['categories', 'news', 'venues'].includes(section.key));
    const guides: Record<string, SectionGuide> = { ...adminSectionGuides, categories: { ...adminSectionGuides.categories, active: false } };
    delete guides.news;
    expect(buildAdminGuideSteps(pages, guides).map(step => step.id)).toEqual(['venues']);
    expect(buildAdminGuideSteps(pages.map(section => ({ ...section, active: false })), guides)).toEqual([]);
  });
  it('derives supported field information from the current page schema', () => {
    const category = sections.find(section => section.key === 'categories')!;
    const step = buildAdminGuideSteps([{ ...category, fields: [...category.fields, { key: 'new', label: 'Nuevo dato' }] }])[0];
    expect(step.fields).toContain('Nuevo dato');
    expect(step.route).toBe('/admin/categories');
    expect(buildAdminGuideSteps(sections).find(step => step.id === 'training_schedules')?.route).toBe('/admin/fechas');
  });
  it('uses reference zooms within the image and current format guidance', () => {
    for (const step of scheduleImportGuide.steps) {
      const rect = step.focus;
      if (rect) {
        expect(rect.x + rect.width).toBeLessThanOrEqual(scheduleImportGuide.width);
        expect(rect.y + rect.height).toBeLessThanOrEqual(scheduleImportGuide.height);
      }
    }
    expect(scheduleImportGuide.steps.find(step => step.id === 'columns')?.actions.join(' ')).toContain('fecha/día, convocatoria, horario en cancha, sede, categoría, observaciones, entrenador y uniforme');
  });
  it('waits for actual image/analysis/save actions and permits omitting an unconfirmed row', () => {
    const state = { hasFile: false, hasRow: true, included: true, category: false, venue: false, time: false, stage: 'upload' as const, busy: false };
    expect(canAdvanceImportTour('file', state)).toBe(false);
    expect(canAdvanceImportTour('analysis', { ...state, hasFile: true })).toBe(false);
    expect(canAdvanceImportTour('category', state)).toBe(false);
    expect(canAdvanceImportTour('category', { ...state, included: false })).toBe(true);
    expect(canAdvanceImportTour('save', { ...state, stage: 'review' })).toBe(false);
    expect(canAdvanceImportTour('save', { ...state, stage: 'done' })).toBe(true);
  });
  it('keeps bubbles inside small screens and real workflow dialogs', () => {
    const size = { width: 306, height: 240 };
    const phone = { left: 0, top: 0, width: 330, height: 650 };
    const position = placeWalkthroughBubble({ left: 240, top: 580, width: 70, height: 40 }, phone, size);
    expect(position.left).toBeGreaterThanOrEqual(12);
    expect(position.left + size.width).toBeLessThanOrEqual(318);
    expect(position.top + size.height).toBeLessThanOrEqual(638);
    const dialog = { left: 100, top: 50, width: 800, height: 600 };
    const inDialog = placeWalkthroughBubble({ left: 800, top: 600, width: 60, height: 30 }, dialog, size);
    expect(inDialog.left).toBeGreaterThanOrEqual(112);
    expect(inDialog.left + size.width).toBeLessThanOrEqual(888);
    expect(inDialog.top + size.height).toBeLessThanOrEqual(638);
  });
});
