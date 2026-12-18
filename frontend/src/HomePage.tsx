import { useNavigate } from 'react-router-dom'
import workplace from './assets/workplace.webp'
import { SearchForm } from './jobs/SearchForm'
import { StatusPage } from './StatusPage'

export function HomePage() {
  const navigate = useNavigate()
  return (
    <div className="home-page">
      <section className="home-search" aria-labelledby="home-heading">
        <div className="hero">
          <h1 id="home-heading">
            Find your <em>next role.</em>
          </h1>
          <img src={workplace} alt="" width="1360" height="766" />
        </div>
        <SearchForm
          compact
          params={new URLSearchParams()}
          apply={(params) => {
            navigate({ pathname: '/jobs', search: params.toString() })
          }}
        />
      </section>
      <StatusPage embedded />
    </div>
  )
}
