import {
  Injectable
} from '@angular/core';

import {
  HttpClient
} from '@angular/common/http';

import {
  catchError,
  map,
  Observable,
  throwError
} from 'rxjs';

import {
  Employee
} from '../models/employee.model';


@Injectable({
  providedIn: 'root'
})
export class EmployeeService {

  /*
   * Requests now go through:
   *
   * Angular proxy
   *      ↓
   * Node backend :3001
   *      ↓
   * JWT and Admin checks
   *      ↓
   * json-server :3000
   */
  private readonly apiUrl =
    '/api/employees';


  constructor(
    private http: HttpClient
  ) {}


  getEmployees():
    Observable<Employee[]> {

    return this.http
      .get<Employee[]>(
        this.apiUrl
      )
      .pipe(

        catchError(error => {

          console.error(
            'Failed to load employees:',
            error
          );

          return throwError(
            () => error
          );

        })

      );
  }


  getEmployeeById(
    id: string
  ): Observable<Employee> {

    return this.http.get<Employee>(
      `${this.apiUrl}/${id}`
    );
  }


  addEmployee(
    employee: Employee
  ): Observable<Employee> {

    return this.http.post<Employee>(
      this.apiUrl,
      employee
    );
  }


  updateEmployee(
    employee: Employee
  ): Observable<Employee> {

    return this.http.put<Employee>(
      `${this.apiUrl}/${employee.id}`,
      employee
    );
  }


  deleteEmployee(
    id: string
  ): Observable<void> {

    return this.http.delete<void>(
      `${this.apiUrl}/${id}`
    );
  }


  getEmployeesByDepartmentId(
    departmentId: string
  ): Observable<Employee[]> {

    return this.getEmployees().pipe(

      map(employees =>
        employees.filter(
          employee =>
            employee.departmentId ===
            departmentId
        )
      )

    );
  }

}