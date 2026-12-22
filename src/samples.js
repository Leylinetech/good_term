// Made-up places for testing. Rents are rough guesses guided by published Toronto-area averages in late 2026. None of these are real homes.
const S = (title, kind, bedrooms, rent, area, near, days, included, details, look) => ({ title, kind, bedrooms, rent, area, near, days, included, details, photos: ['living', 'bedroom', 'kitchen'].map((r) => `${r}${look}`) });
export const SAMPLES = [
  S('Compact studio by the streetcar', 'Condo', 0, 1750, 'Downtown', 'King and Spadina', 10, ['Heat', 'Water', 'Air conditioning', 'Laundry in the home'], 'An open studio with a full kitchen and a deep closet. The streetcar stops outside.', 0),
  S('One-bedroom with a city view', 'Condo', 1, 2250, 'Downtown', 'St. Lawrence Market', 25, ['Heat', 'Water', 'Air conditioning', 'Dishwasher', 'Laundry in the home', 'Balcony or yard'], 'Bright corner unit on a high floor, with a balcony big enough for two chairs.', 1),
  S('Two-bedroom steps from the subway', 'Apartment', 2, 2950, 'Midtown', 'Eglinton station', 40, ['Heat', 'Water', 'Laundry in the building'], 'Large rooms in an older low-rise building. Good storage and a quiet courtyard.', 2),
  S('Main floor of a brick semi', 'Part of a house', 2, 2850, 'East End', 'Greenwood Park', 32, ['Heat', 'Water', 'Electricity', 'Balcony or yard'], 'High ceilings, original wood floors and a shared backyard.', 3),
  S('One-bedroom above a quiet shop', 'Apartment', 1, 2050, 'West End', 'Dufferin Grove', 5, ['Heat', 'Water'], 'Second floor walk-up with large front windows and a renovated bathroom.', 0),
  S('Basement one-bedroom, own entrance', 'Basement apartment', 1, 1650, 'East York', 'Woodbine station', 0, ['Heat', 'Water', 'Electricity', 'Internet', 'Laundry in the building'], 'Separate side entrance, good ceiling height, and all utilities included.', 1),
  S('Renovated one-bedroom', 'Apartment', 1, 1950, 'North York', 'Finch station', 18, ['Heat', 'Water', 'Parking', 'Step-free entrance'], 'New kitchen and floors in a well-kept building with an elevator.', 2),
  S('Three-bedroom townhouse', 'Townhouse', 3, 3400, 'North York', 'Downsview Park', 60, ['Air conditioning', 'Dishwasher', 'Laundry in the home', 'Parking', 'Balcony or yard'], 'Three floors, a small yard and indoor parking for one car.', 3),
  S('Sunny one-bedroom near the bluffs', 'Apartment', 1, 1850, 'Scarborough', 'Scarborough Bluffs', 14, ['Heat', 'Water', 'Parking', 'Balcony or yard'], 'South-facing balcony and an easy walk to the lake.', 0),
  S('Two-bedroom by the lake', 'Condo', 2, 2700, 'Etobicoke', 'Humber Bay', 35, ['Heat', 'Water', 'Air conditioning', 'Dishwasher', 'Laundry in the home', 'Parking'], 'Split bedrooms, two bathrooms and a path to the waterfront downstairs.', 1),
  S('One-bedroom plus den', 'Condo', 1, 2100, 'Mississauga', 'Square One', 21, ['Heat', 'Water', 'Air conditioning', 'Dishwasher', 'Laundry in the home', 'Parking'], 'The den fits a desk or a small guest bed.', 2),
  S('Whole house with a yard', 'House', 3, 3100, 'Brampton', 'Gage Park', 50, ['Air conditioning', 'Laundry in the home', 'Parking', 'Balcony or yard'], 'Detached house on a quiet street with a fenced yard and a two-car driveway.', 3),
];
