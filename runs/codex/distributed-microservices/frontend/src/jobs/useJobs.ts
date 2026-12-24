import { useResource, useMutation } from '../shared/useResource'
import { jobsRequest } from './api'

export function useJobs<T>(path: string, token: string | null = null, logout?: () => void) {
  return useResource<T>(jobsRequest, path, token, logout)
}

export function useJobMutation(token: string, logout: () => void) {
  return useMutation(jobsRequest, token, logout)
}
