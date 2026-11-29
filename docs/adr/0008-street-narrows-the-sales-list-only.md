# A Street narrows the Sales list and has no figures of its own

A Visitor can search for a Street. Choosing one selects the Arrondissement or the Commune that contains it, and the Sales list then shows only the Sales on that Street. Every count, median, chart and map colour still describes the whole Area.

We considered making the Street a part of the Selection, so that every panel would follow it. We decided against it for two reasons. Most Streets have too few Sales in five years to support a median or a Change, so most panels would be empty or misleading. A median for one Street is also close to an estimate for one home, and the site never gives a Valuation (record 0005).

Figures for a Street will be suggested again, so this record exists to show that the limit is deliberate.

## Consequences

- A Street is not an Area and is not part of a Selection. The Sales list is the only panel that reads it.
- A change of Area removes the chosen Street. A change of property type or Period keeps it.
- The search shows no count of Sales for a Street, because that count would cover all property types and dates and would disagree with the Sales list.
