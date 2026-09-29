import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { PublicLayout, Home, About, Staff, Categories, CategoryDetail, Fechas, Matches, Events, EventDetail, News, ArticleDetail, Registration, Contact, NotFound } from './pages/Public';

const Admin = lazy(() => import('./pages/Admin'));

export default function App() {
  return <Routes>
    <Route path="/admin/*" element={<Suspense fallback={<div className="page-loading">Cargando administración…</div>}><Admin /></Suspense>} />
    <Route element={<PublicLayout />}>
      <Route index element={<Home />} />
      <Route path="nosotros" element={<About />} />
      <Route path="cuerpo-tecnico" element={<Staff />} />
      <Route path="categorias" element={<Categories />} />
      <Route path="categorias/:slug" element={<CategoryDetail />} />
      <Route path="partidos" element={<Matches />} />
      <Route path="fechas" element={<Fechas />} />
      <Route path="eventos" element={<Events />} />
      <Route path="eventos/:slug" element={<EventDetail />} />
      <Route path="noticias" element={<News />} />
      <Route path="noticias/:slug" element={<ArticleDetail />} />
      <Route path="inscripciones" element={<Registration />} />
      <Route path="contacto" element={<Contact />} />
      <Route path="*" element={<NotFound />} />
    </Route>
  </Routes>;
}
