import Home from '../page';

// The Education Consultancy's own sign-in door. Same portal, but a signed-out visitor sees only this project's sign-in —
// nothing of the Visit Visa project is shown here, and nothing of Education is shown at "/".
export default function EducationDoor() {
  return <Home />;
}
