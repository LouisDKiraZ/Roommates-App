import { apiClient } from "@/lib/api/client";
import type { Apartment } from "@/types";

export async function getApartmentForUser(_userId: string): Promise<Apartment | null> {
  return apiClient.get<Apartment | null>("/apartments/mine");
}

export async function createApartment(params: {
  name: string;
  address: string;
  ownerId: string;
}): Promise<Apartment> {
  return apiClient.post<Apartment>("/apartments", { name: params.name, address: params.address });
}
